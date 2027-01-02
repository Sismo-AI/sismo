from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sismo_agente.clientes.portas import (
    ClientePagamentos,
    ClienteSensor,
    ClienteVendedor,
    RegistradorHistorico,
    format_instante_utc_ms,
    validate_payload_contrato,
)
from sismo_agente.decisao.avaliar_decisao import (
    LaudoDiagnostico,
    PedidoCompraProposto,
    evaluate_decisao_reparo,
)
from sismo_agente.decisao.config_maquina import ConfigOperacionalMaquina, get_config_maquina
from sismo_agente.decisao.explicar_decisao import truncate_texto_auditoria
from sismo_agente.manual.repositorio_manual import RepositorioManual
from sismo_agente.orquestrador.agente_strands import (
    LIMITE_RESPOSTA_CHAT,
    RedatorContextual,
    RedatorDeterministicoStub,
)
from sismo_agente.orquestrador.repositorio_estado import EstadoChamado, RepositorioEstadoAgente
from sismo_agente.tipos import ResultadoConsultaManual, TrechoManualRecuperado


@dataclass(frozen=True)
class ResultadoFluxo:
    status: str
    chamado_id: str
    detalhe: str
    estado_compra: str | None = None


def _build_evento(
    *,
    evento_id: str,
    chamado_id: str,
    empresa_id: str,
    maquina_id: str,
    instante: datetime,
    etapa: str,
    descricao: str,
    trecho_manual: dict[str, Any] | None = None,
    conta_decisao: dict[str, int] | None = None,
    chave_compra: str | None = None,
    estado: str | None = None,
    motivo: str | None = None,
) -> dict[str, Any]:
    evento: dict[str, Any] = {
        "eventoId": evento_id,
        "chamadoId": chamado_id,
        "empresaId": empresa_id,
        "maquinaId": maquina_id,
        "instante": format_instante_utc_ms(instante),
        "origem": "agente",
        "etapa": etapa,
        "descricao": truncate_texto_auditoria(descricao),
    }
    if trecho_manual is not None:
        evento["trechoManual"] = trecho_manual
    if conta_decisao is not None:
        evento["contaDecisao"] = conta_decisao
    if chave_compra is not None:
        evento["chaveCompra"] = chave_compra
    if estado is not None:
        evento["estado"] = estado
    if motivo is not None:
        evento["motivo"] = motivo
    return evento


def _reconstruir_consulta_manual(trecho_dict: dict[str, Any]) -> ResultadoConsultaManual:
    trecho = TrechoManualRecuperado(
        documento=str(trecho_dict["documento"]),
        pagina=int(trecho_dict["pagina"]),
        titulo_secao=str(trecho_dict.get("tituloSecao") or ""),
        texto=str(trecho_dict["texto"]),
        confianca=float(trecho_dict.get("confianca", 1.0)),
        codigos_peca_citados=tuple(str(item) for item in (trecho_dict.get("codigosPecaCitados") or ())),
    )
    return ResultadoConsultaManual(
        encontrado=True,
        confiavel=True,
        trecho=trecho,
        motivo_incerteza=None,
    )


def _extrair_laudo(entrega: dict[str, Any]) -> LaudoDiagnostico:
    diag = entrega["diagnostico"]
    codigo_peca = diag.get("codigoPeca")
    return LaudoDiagnostico(
        causa_provavel=str(diag["causaProvavel"]),
        confianca=float(diag["confianca"]),
        dias_ate_falha=int(diag["diasAteFalha"]),
        precisa_peca=bool(diag["precisaPeca"]),
        codigo_peca=str(codigo_peca) if isinstance(codigo_peca, str) else None,
    )


def _build_laudo_dict(laudo: LaudoDiagnostico) -> dict[str, Any]:
    dados: dict[str, Any] = {
        "causaProvavel": laudo.causa_provavel,
        "confianca": laudo.confianca,
        "diasAteFalha": laudo.dias_ate_falha,
        "precisaPeca": laudo.precisa_peca,
    }
    if laudo.codigo_peca is not None:
        dados["codigoPeca"] = laudo.codigo_peca
    return dados


def _reconstruir_laudo(dados: dict[str, Any]) -> LaudoDiagnostico:
    codigo_peca = dados.get("codigoPeca")
    return LaudoDiagnostico(
        causa_provavel=str(dados["causaProvavel"]),
        confianca=float(dados["confianca"]),
        dias_ate_falha=int(dados["diasAteFalha"]),
        precisa_peca=bool(dados["precisaPeca"]),
        codigo_peca=str(codigo_peca) if isinstance(codigo_peca, str) else None,
    )


def _tipo_from_chave(chave_compra: str) -> str:
    return chave_compra.split(":")[-1]


class OrquestradorChamados:
    def __init__(
        self,
        *,
        repositorio_manual: RepositorioManual,
        cliente_vendedor: ClienteVendedor,
        cliente_pagamentos: ClientePagamentos,
        cliente_sensor: ClienteSensor,
        registrador_historico: RegistradorHistorico,
        repositorio_estado: RepositorioEstadoAgente,
        fallback_manual: RepositorioManual | None = None,
        redator: RedatorContextual | None = None,
        relogio: Callable[[], datetime] | None = None,
        oferta_diagnostico_padrao: str = "ofe-diag-01",
        fornecedor_diagnostico_padrao: str = "forn-diag-01",
    ) -> None:
        self._repositorio_manual = repositorio_manual
        self._fallback_manual = fallback_manual
        self._cliente_vendedor = cliente_vendedor
        self._cliente_pagamentos = cliente_pagamentos
        self._cliente_sensor = cliente_sensor
        self._registrador_historico = registrador_historico
        self._repositorio_estado = repositorio_estado
        self._redator: RedatorContextual = redator or RedatorDeterministicoStub()
        self._relogio: Callable[[], datetime] = relogio or (lambda: datetime.now(UTC))
        self._oferta_diagnostico_padrao = oferta_diagnostico_padrao
        self._fornecedor_diagnostico_padrao = fornecedor_diagnostico_padrao
        self._eventos_em_execucao: set[tuple[str, str, str]] = set()

    def _get_config_maquina(self, maquina_id: str) -> ConfigOperacionalMaquina:
        config = get_config_maquina(maquina_id)
        if config is not None:
            return config
        return ConfigOperacionalMaquina(
            maquina_id=maquina_id,
            custo_hora_parada_centavos=800_000,
        )

    def _emit_evento(
        self,
        *,
        evento_id: str,
        chamado_id: str,
        empresa_id: str,
        maquina_id: str,
        etapa: str,
        descricao: str,
        trecho_manual: dict[str, Any] | None = None,
        conta_decisao: dict[str, int] | None = None,
        chave_compra: str | None = None,
        estado: str | None = None,
        motivo: str | None = None,
    ) -> None:
        evento = _build_evento(
            evento_id=evento_id,
            chamado_id=chamado_id,
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            instante=self._relogio(),
            etapa=etapa,
            descricao=descricao,
            trecho_manual=trecho_manual,
            conta_decisao=conta_decisao,
            chave_compra=chave_compra,
            estado=estado,
            motivo=motivo,
        )
        resultado = self._registrador_historico.record_evento(evento)
        if not resultado.ok:
            raise RuntimeError(resultado.erro or "Falha ao registrar evento no histórico.")

    def _search_manual_com_contingencia(self, maquina_id: str, consulta_texto: str) -> ResultadoConsultaManual:
        try:
            consulta = self._repositorio_manual.search_manual(maquina_id, consulta_texto)
        except Exception:
            if self._fallback_manual is not None:
                return self._fallback_manual.search_manual(maquina_id, consulta_texto)
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="base de conhecimento indisponível",
            )
        if not consulta.encontrado and self._fallback_manual is not None:
            return self._fallback_manual.search_manual(maquina_id, consulta_texto)
        return consulta

    def _executar_compra(self, estado: EstadoChamado, tipo: str, pedido: dict[str, str]) -> dict[str, Any]:
        estado.pedidos_por_tipo[tipo] = dict(pedido)
        estado.tentativas += 1
        self._repositorio_estado.save_estado_chamado(estado)
        resultado = self._cliente_pagamentos.create_compra(pedido)
        if not resultado.ok or resultado.dados is None:
            raise RuntimeError(resultado.erro or "Falha ao chamar pagamentos.")
        return resultado.dados

    def _handle_compra_nao_confirmada(
        self,
        estado: EstadoChamado,
        tipo: str,
        chave_compra: str,
        resultado: dict[str, Any],
    ) -> ResultadoFluxo:
        estado_compra = str(resultado["estado"])
        motivo = str(resultado.get("motivo", ""))
        if estado_compra == "recusada":
            descricao = (
                f"Compra de {tipo} recusada por uma pessoa. Aguardando reabertura administrativa."
                if motivo == "aprovacao_recusada"
                else f"Compra de {tipo} recusada ({motivo or 'motivo não informado'}). Escalonado para equipe humana."
            )
            self._emit_evento(
                evento_id=f"{estado.chamado_id}:pessoa:recusa:{tipo}",
                chamado_id=estado.chamado_id,
                empresa_id=estado.empresa_id,
                maquina_id=estado.maquina_id,
                etapa="precisa_de_uma_pessoa",
                descricao=descricao,
                chave_compra=chave_compra,
                estado=estado_compra,
                motivo=motivo or None,
            )
            estado.ativo = False
            self._repositorio_estado.save_estado_chamado(estado)
            return ResultadoFluxo(
                status="escalado_humano",
                chamado_id=estado.chamado_id,
                detalhe=f"compra de {tipo} recusada ({motivo})",
                estado_compra=estado_compra,
            )
        return ResultadoFluxo(
            status="aguardando_retomada",
            chamado_id=estado.chamado_id,
            detalhe=f"compra de {tipo} em estado {estado_compra}",
            estado_compra=estado_compra,
        )

    def _decidir_e_comprar_reparo(
        self,
        estado: EstadoChamado,
        *,
        apenas_tecnico: bool = False,
    ) -> ResultadoFluxo:
        if estado.trecho_manual is None or estado.laudo is None:
            self._emit_evento(
                evento_id=f"{estado.chamado_id}:pessoa:estado-incompleto",
                chamado_id=estado.chamado_id,
                empresa_id=estado.empresa_id,
                maquina_id=estado.maquina_id,
                etapa="precisa_de_uma_pessoa",
                descricao="Estado do chamado incompleto para decidir reparo.",
            )
            estado.ativo = False
            self._repositorio_estado.save_estado_chamado(estado)
            return ResultadoFluxo(
                status="escalado_humano",
                chamado_id=estado.chamado_id,
                detalhe="estado incompleto para decisão",
            )

        laudo = _reconstruir_laudo(estado.laudo)
        resultado_ofertas = self._cliente_vendedor.list_ofertas(laudo.codigo_peca if laudo.precisa_peca else None)
        if not resultado_ofertas.ok:
            raise RuntimeError(resultado_ofertas.erro or "Falha ao listar ofertas do vendedor.")

        plano = evaluate_decisao_reparo(
            empresa_id=estado.empresa_id,
            maquina_id=estado.maquina_id,
            chamado_id=estado.chamado_id,
            consulta_manual=_reconstruir_consulta_manual(estado.trecho_manual),
            laudo_diagnostico=laudo,
            ofertas_disponiveis=resultado_ofertas.ofertas,
            config_maquina=self._get_config_maquina(estado.maquina_id),
            instante_referencia=self._relogio(),
        )

        if plano.acao == "dispensar_compra":
            self._emit_evento(
                evento_id=f"{estado.chamado_id}:decisao:dispensada",
                chamado_id=estado.chamado_id,
                empresa_id=estado.empresa_id,
                maquina_id=estado.maquina_id,
                etapa="decisao",
                descricao=plano.explicacao,
            )
            estado.ativo = False
            self._repositorio_estado.save_estado_chamado(estado)
            return ResultadoFluxo(
                status="dispensada",
                chamado_id=estado.chamado_id,
                detalhe=plano.explicacao,
            )

        if plano.acao == "escalar_humano" or plano.pedido_peca is None or plano.pedido_tecnico is None:
            self._emit_evento(
                evento_id=f"{estado.chamado_id}:pessoa:decisao",
                chamado_id=estado.chamado_id,
                empresa_id=estado.empresa_id,
                maquina_id=estado.maquina_id,
                etapa="precisa_de_uma_pessoa",
                descricao=plano.explicacao,
            )
            estado.ativo = False
            self._repositorio_estado.save_estado_chamado(estado)
            return ResultadoFluxo(
                status="escalado_humano",
                chamado_id=estado.chamado_id,
                detalhe=plano.explicacao,
            )

        conta_dict = plano.conta_decisao.to_dict() if plano.conta_decisao is not None else None
        if apenas_tecnico:
            plano_atual = dict(estado.plano_decisao or {})
            plano_atual["pedidoTecnico"] = plano.pedido_tecnico.to_dict()
            plano_atual["contaDecisao"] = conta_dict
            plano_atual["explicacao"] = plano.explicacao
            estado.plano_decisao = plano_atual
            self._repositorio_estado.save_estado_chamado(estado)
            return self._comprar_tecnico(estado, plano.pedido_tecnico.to_dict())

        estado.plano_decisao = {
            "pedidoPeca": plano.pedido_peca.to_dict(),
            "pedidoTecnico": plano.pedido_tecnico.to_dict(),
            "contaDecisao": conta_dict,
            "explicacao": plano.explicacao,
        }
        self._repositorio_estado.save_estado_chamado(estado)

        self._emit_evento(
            evento_id=f"{estado.chamado_id}:decisao:reparo",
            chamado_id=estado.chamado_id,
            empresa_id=estado.empresa_id,
            maquina_id=estado.maquina_id,
            etapa="decisao",
            descricao=plano.explicacao,
            conta_decisao=conta_dict,
        )

        resultado_peca = self._executar_compra(estado, "peca", plano.pedido_peca.to_dict())
        if str(resultado_peca["estado"]) != "confirmada":
            return self._handle_compra_nao_confirmada(
                estado,
                "peca",
                f"{estado.chamado_id}:peca",
                resultado_peca,
            )

        return self._comprar_tecnico(estado, plano.pedido_tecnico.to_dict())

    def _comprar_tecnico(self, estado: EstadoChamado, pedido_tecnico: dict[str, str]) -> ResultadoFluxo:
        resultado_tecnico = self._executar_compra(estado, "tecnico", pedido_tecnico)
        if str(resultado_tecnico["estado"]) != "confirmada":
            return self._handle_compra_nao_confirmada(
                estado,
                "tecnico",
                f"{estado.chamado_id}:tecnico",
                resultado_tecnico,
            )
        return ResultadoFluxo(
            status="aguardando_normalizacao",
            chamado_id=estado.chamado_id,
            detalhe="peça e técnico confirmados; aguardando verificação de normalização",
            estado_compra="confirmada",
        )

    def process_alerta(self, alerta: dict[str, Any]) -> ResultadoFluxo:
        erro = validate_payload_contrato("alerta.schema.json", alerta)
        if erro is not None:
            return ResultadoFluxo(status="invalido", chamado_id=str(alerta.get("chamadoId", "")), detalhe=erro)

        empresa_id = str(alerta["empresaId"])
        maquina_id = str(alerta["maquinaId"])
        chamado_id = str(alerta["chamadoId"])

        chamado_ativo = self._repositorio_estado.find_chamado_ativo_maquina(empresa_id, maquina_id)
        if chamado_ativo is not None and chamado_ativo != chamado_id:
            self._emit_evento(
                evento_id=f"{chamado_id}:pessoa:chamado-ativo",
                chamado_id=chamado_id,
                empresa_id=empresa_id,
                maquina_id=maquina_id,
                etapa="precisa_de_uma_pessoa",
                descricao=(
                    f"Já existe chamado ativo ({chamado_ativo}) para a máquina {maquina_id}. "
                    f"Nenhuma compra duplicada foi iniciada."
                ),
            )
            return ResultadoFluxo(
                status="escalado_humano",
                chamado_id=chamado_id,
                detalhe=f"chamado ativo existente: {chamado_ativo}",
            )

        estado_existente = self._repositorio_estado.get_estado_chamado(empresa_id, chamado_id)
        if estado_existente is not None and (
            not estado_existente.ativo or "diagnostico" in estado_existente.pedidos_por_tipo
        ):
            return ResultadoFluxo(
                status="duplicado",
                chamado_id=chamado_id,
                detalhe="alerta já processado para este chamado",
            )

        leitura_previa = self._cliente_sensor.read_leitura(empresa_id, maquina_id)
        if not leitura_previa.ok or leitura_previa.dados is None:
            self._emit_evento(
                evento_id=f"{chamado_id}:pessoa:sensor-indisponivel",
                chamado_id=chamado_id,
                empresa_id=empresa_id,
                maquina_id=maquina_id,
                etapa="precisa_de_uma_pessoa",
                descricao=leitura_previa.erro or "Falha ao consultar leitura atual do sensor antes da compra.",
            )
            return ResultadoFluxo(
                status="escalado_humano",
                chamado_id=chamado_id,
                detalhe="leitura prévia do sensor indisponível",
            )

        if bool(leitura_previa.dados["normal"]):
            estado_normal = EstadoChamado(
                empresa_id=empresa_id,
                maquina_id=maquina_id,
                chamado_id=chamado_id,
                ativo=False,
            )
            self._emit_evento(
                evento_id=f"{chamado_id}:normalizacao:previa",
                chamado_id=chamado_id,
                empresa_id=empresa_id,
                maquina_id=maquina_id,
                etapa="normalizacao",
                descricao="Leitura atual do sensor já está normal antes da compra. Chamado encerrado sem gastos.",
            )
            self._repositorio_estado.save_estado_chamado(estado_normal)
            return ResultadoFluxo(
                status="normalizada",
                chamado_id=chamado_id,
                detalhe="máquina já normalizada antes da primeira compra",
            )

        estado = self._repositorio_estado.get_estado_chamado(empresa_id, chamado_id) or EstadoChamado(
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            chamado_id=chamado_id,
            ativo=True,
            causa_inicial="vibracao alta no motor",
        )
        self._repositorio_estado.save_estado_chamado(estado)

        consulta = self._search_manual_com_contingencia(maquina_id, "vibracao alta no motor")
        if not consulta.confiavel or consulta.trecho is None:
            self._emit_evento(
                evento_id=f"{chamado_id}:pessoa:manual",
                chamado_id=chamado_id,
                empresa_id=empresa_id,
                maquina_id=maquina_id,
                etapa="precisa_de_uma_pessoa",
                descricao="Manual não retornou trecho confiável para orientar o reparo.",
            )
            estado.ativo = False
            self._repositorio_estado.save_estado_chamado(estado)
            return ResultadoFluxo(
                status="escalado_humano",
                chamado_id=chamado_id,
                detalhe="manual inconclusivo",
            )

        trecho = consulta.trecho
        trecho_evento = {
            "documento": trecho.documento,
            "pagina": trecho.pagina,
            "texto": trecho.texto[:2000],
        }
        estado.trecho_manual = {
            **trecho_evento,
            "tituloSecao": trecho.titulo_secao,
            "confianca": trecho.confianca,
            "codigosPecaCitados": list(trecho.codigos_peca_citados),
        }
        self._repositorio_estado.save_estado_chamado(estado)

        self._emit_evento(
            evento_id=f"{chamado_id}:manual:1",
            chamado_id=chamado_id,
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            etapa="manual",
            descricao=f"Trecho encontrado em {trecho.documento}, pág. {trecho.pagina}.",
            trecho_manual=trecho_evento,
        )

        pedido_diag = PedidoCompraProposto(
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            chamado_id=chamado_id,
            fornecedor_id=self._fornecedor_diagnostico_padrao,
            oferta_id=self._oferta_diagnostico_padrao,
            justificativa=truncate_texto_auditoria(
                f"Diagnóstico remoto para alerta de vibração em {maquina_id}, "
                f"conforme {trecho.documento}, pág. {trecho.pagina}."
            ),
        ).to_dict()

        resultado_diag = self._executar_compra(estado, "diagnostico", pedido_diag)
        if str(resultado_diag["estado"]) != "confirmada":
            return self._handle_compra_nao_confirmada(
                estado,
                "diagnostico",
                f"{chamado_id}:diagnostico",
                resultado_diag,
            )

        entrega = resultado_diag.get("entrega")
        if not isinstance(entrega, dict) or "diagnostico" not in entrega:
            raise RuntimeError("Entrega de diagnóstico sem laudo.")
        estado.laudo = _build_laudo_dict(_extrair_laudo(entrega))
        self._repositorio_estado.save_estado_chamado(estado)

        return self._decidir_e_comprar_reparo(estado)

    def _marcar_evento_concluido(self, estado: EstadoChamado, evento_id: str) -> None:
        if evento_id not in estado.eventos_concluidos:
            estado.eventos_concluidos.append(evento_id)
        self._repositorio_estado.save_estado_chamado(estado)

    def _processar_compra_retomada(
        self,
        estado: EstadoChamado,
        chave_compra: str,
    ) -> ResultadoFluxo:
        tipo = _tipo_from_chave(chave_compra)
        pedido = estado.pedidos_por_tipo.get(tipo)
        if pedido is None:
            raise RuntimeError(f"Pedido guardado ausente para {chave_compra}.")
        resultado = self._executar_compra(estado, tipo, pedido)
        if str(resultado["estado"]) != "confirmada":
            return self._handle_compra_nao_confirmada(estado, tipo, chave_compra, resultado)
        if tipo == "diagnostico":
            entrega = resultado.get("entrega")
            if not isinstance(entrega, dict) or "diagnostico" not in entrega:
                raise RuntimeError("Entrega de diagnóstico sem laudo.")
            estado.laudo = _build_laudo_dict(_extrair_laudo(entrega))
            self._repositorio_estado.save_estado_chamado(estado)
            return self._decidir_e_comprar_reparo(estado)
        if tipo == "peca":
            plano = estado.plano_decisao or {}
            pedido_tecnico = plano.get("pedidoTecnico")
            if not isinstance(pedido_tecnico, dict):
                return self._decidir_e_comprar_reparo(estado)
            return self._comprar_tecnico(estado, pedido_tecnico)
        return ResultadoFluxo(
            status="aguardando_normalizacao",
            chamado_id=estado.chamado_id,
            detalhe="técnico confirmado; aguardando normalização",
            estado_compra="confirmada",
        )

    def _processar_nova_oferta_ou_reabertura(
        self,
        estado: EstadoChamado,
        chave_compra: str,
    ) -> ResultadoFluxo:
        tipo = _tipo_from_chave(chave_compra)
        if tipo == "diagnostico":
            pedido = estado.pedidos_por_tipo.get("diagnostico")
            if pedido is None:
                raise RuntimeError(f"Pedido guardado ausente para {chave_compra}.")
            resultado = self._executar_compra(estado, "diagnostico", pedido)
            if str(resultado["estado"]) != "confirmada":
                return self._handle_compra_nao_confirmada(estado, "diagnostico", chave_compra, resultado)
            entrega = resultado.get("entrega")
            if not isinstance(entrega, dict) or "diagnostico" not in entrega:
                raise RuntimeError("Entrega de diagnóstico sem laudo.")
            estado.laudo = _build_laudo_dict(_extrair_laudo(entrega))
            self._repositorio_estado.save_estado_chamado(estado)
            return self._decidir_e_comprar_reparo(estado)
        if tipo == "tecnico":
            return self._decidir_e_comprar_reparo(estado, apenas_tecnico=True)
        return self._decidir_e_comprar_reparo(estado)

    def process_retomada(self, retomada: dict[str, Any]) -> ResultadoFluxo:
        erro = validate_payload_contrato("retomada-chamado.schema.json", retomada)
        if erro is not None:
            return ResultadoFluxo(status="invalido", chamado_id=str(retomada.get("chamadoId", "")), detalhe=erro)

        evento_id = str(retomada["eventoId"])
        empresa_id = str(retomada["empresaId"])
        maquina_id = str(retomada["maquinaId"])
        chamado_id = str(retomada["chamadoId"])
        motivo = str(retomada["motivo"])
        chave_compra = retomada.get("chaveCompra")

        estado = self._repositorio_estado.get_estado_chamado(empresa_id, chamado_id) or EstadoChamado(
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            chamado_id=chamado_id,
            ativo=True,
        )
        if evento_id in estado.eventos_concluidos:
            return ResultadoFluxo(status="duplicado", chamado_id=chamado_id, detalhe="eventoId já processado")

        chave_execucao = (empresa_id, chamado_id, evento_id)
        if chave_execucao in self._eventos_em_execucao:
            return ResultadoFluxo(
                status="em_andamento",
                chamado_id=chamado_id,
                detalhe="eventoId já está em execução",
            )

        self._eventos_em_execucao.add(chave_execucao)
        try:
            if motivo == "aprovacao_recusada":
                self._emit_evento(
                    evento_id=evento_id,
                    chamado_id=chamado_id,
                    empresa_id=empresa_id,
                    maquina_id=maquina_id,
                    etapa="precisa_de_uma_pessoa",
                    descricao="Aprovação recusada por uma pessoa. O chamado aguarda reabertura administrativa.",
                    chave_compra=str(chave_compra) if isinstance(chave_compra, str) else None,
                    motivo="aprovacao_recusada",
                )
                estado.ativo = False
                resultado_fluxo = ResultadoFluxo(
                    status="escalado_humano",
                    chamado_id=chamado_id,
                    detalhe="aprovação recusada",
                )
            elif motivo in ("compra_retomada", "pagamento_pendente"):
                resultado_fluxo = self._processar_compra_retomada(estado, str(chave_compra))
            elif motivo in ("aprovacao_vencida", "compra_reaberta"):
                if motivo == "compra_reaberta":
                    estado.ativo = True
                    self._repositorio_estado.save_estado_chamado(estado)
                resultado_fluxo = self._processar_nova_oferta_ou_reabertura(estado, str(chave_compra))
            else:
                leitura = self._cliente_sensor.read_leitura(empresa_id, maquina_id)
                if not leitura.ok or leitura.dados is None:
                    self._emit_evento(
                        evento_id=f"{chamado_id}:pessoa:sensor-pos-reparo",
                        chamado_id=chamado_id,
                        empresa_id=empresa_id,
                        maquina_id=maquina_id,
                        etapa="precisa_de_uma_pessoa",
                        descricao=leitura.erro or "Falha ao consultar sensor após o reparo.",
                    )
                    resultado_fluxo = ResultadoFluxo(
                        status="escalado_humano",
                        chamado_id=chamado_id,
                        detalhe="falha ao verificar normalização no sensor",
                    )
                elif bool(leitura.dados["normal"]):
                    self._emit_evento(
                        evento_id=evento_id,
                        chamado_id=chamado_id,
                        empresa_id=empresa_id,
                        maquina_id=maquina_id,
                        etapa="normalizacao",
                        descricao="Sensor confirmou vibração normal após o reparo. Chamado encerrado.",
                    )
                    estado.ativo = False
                    resultado_fluxo = ResultadoFluxo(
                        status="normalizada",
                        chamado_id=chamado_id,
                        detalhe="máquina normalizada após reparo",
                    )
                else:
                    self._emit_evento(
                        evento_id=f"{chamado_id}:pessoa:nao-normalizou",
                        chamado_id=chamado_id,
                        empresa_id=empresa_id,
                        maquina_id=maquina_id,
                        etapa="precisa_de_uma_pessoa",
                        descricao="Sensor ainda detecta vibração anormal após o reparo.",
                    )
                    resultado_fluxo = ResultadoFluxo(
                        status="escalado_humano",
                        chamado_id=chamado_id,
                        detalhe="vibração permanece anormal",
                    )

            self._marcar_evento_concluido(estado, evento_id)
            return resultado_fluxo
        finally:
            self._eventos_em_execucao.discard(chave_execucao)

    def process_chat(self, mensagem: dict[str, Any]) -> dict[str, str]:
        erro = validate_payload_contrato("mensagem-chat.schema.json", mensagem)
        if erro is not None:
            raise ValueError(erro)

        empresa_id = str(mensagem["empresaId"])
        chamado_id = str(mensagem["chamadoId"])
        maquina_id = str(mensagem["maquinaId"])
        mensagem_id = str(mensagem["mensagemId"])

        cacheada = self._repositorio_estado.get_resposta_chat(empresa_id, chamado_id, mensagem_id)
        if cacheada is not None:
            return cacheada

        estado = self._repositorio_estado.get_estado_chamado(empresa_id, chamado_id)
        nota_seguranca = ""
        estado_resumo = "sem registro de execução ainda"
        if estado is not None:
            estado_resumo = "ativo" if estado.ativo else "encerrado ou aguardando decisão humana"
            if estado.plano_decisao is not None and isinstance(estado.plano_decisao.get("explicacao"), str):
                nota_seguranca = estado.plano_decisao["explicacao"]

        texto_resposta = self._redator.build_resposta_chat(
            {
                "empresaId": empresa_id,
                "chamadoId": chamado_id,
                "maquinaId": maquina_id,
                "estadoResumo": estado_resumo,
                "notaSeguranca": nota_seguranca,
                "textoUsuario": str(mensagem["texto"]),
                "anteriores": mensagem["anteriores"],
            }
        )
        resposta = {
            "mensagemId": mensagem_id,
            "texto": truncate_texto_auditoria(texto_resposta, limite=LIMITE_RESPOSTA_CHAT),
        }
        erro_saida = validate_payload_contrato("resposta-chat.schema.json", resposta)
        if erro_saida is not None:
            raise RuntimeError(erro_saida)

        self._repositorio_estado.save_resposta_chat(empresa_id, chamado_id, mensagem_id, resposta)
        return resposta
