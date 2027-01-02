import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, tzinfo
from typing import Literal
from zoneinfo import ZoneInfo

from sismo_agente.decisao.config_maquina import ConfigOperacionalMaquina
from sismo_agente.decisao.explicar_decisao import (
    build_explicacao_decisao,
    build_justificativa_pedido,
)
from sismo_agente.tipos import ReferenciaTrechoManual, ResultadoConsultaManual

AcaoDecisao = Literal["comprar_reparo", "dispensar_compra", "escalar_humano"]
SituacaoDecisao = Literal[
    "falha_com_janela_domingo",
    "falha_urgente_expresso",
    "falha_urgente_comum",
    "ajuste_interno_sem_peca",
    "manual_inconclusivo",
    "diagnostico_incerto",
    "sem_oferta_compativel",
    "pedido_especifico_sujeito_mandato",
]
TipoOferta = Literal["diagnostico", "peca", "tecnico"]


@dataclass(frozen=True)
class LaudoDiagnostico:
    causa_provavel: str
    confianca: float
    dias_ate_falha: int
    precisa_peca: bool
    codigo_peca: str | None = None


@dataclass(frozen=True)
class ContaDecisao:
    custo_parada_centavos: int
    custo_reparo_centavos: int
    prazo_horas: int

    def to_dict(self) -> dict[str, int]:
        return {
            "custoParadaCentavos": self.custo_parada_centavos,
            "custoReparoCentavos": self.custo_reparo_centavos,
            "prazoHoras": self.prazo_horas,
        }


@dataclass(frozen=True)
class OfertaCatalogo:
    oferta_id: str
    fornecedor_id: str
    tipo: TipoOferta
    descricao: str
    preco_centavos: int
    prazo_horas: int
    valida_ate: str
    codigo_peca: str | None = None
    atendimento_em: str | None = None


@dataclass(frozen=True)
class PedidoCompraProposto:
    empresa_id: str
    maquina_id: str
    chamado_id: str
    fornecedor_id: str
    oferta_id: str
    justificativa: str

    def to_dict(self) -> dict[str, str]:
        return {
            "empresaId": self.empresa_id,
            "maquinaId": self.maquina_id,
            "chamadoId": self.chamado_id,
            "fornecedorId": self.fornecedor_id,
            "ofertaId": self.oferta_id,
            "justificativa": self.justificativa,
        }


@dataclass(frozen=True)
class PlanoDecisaoReparo:
    acao: AcaoDecisao
    situacao_identificada: SituacaoDecisao
    pedido_peca: PedidoCompraProposto | None
    pedido_tecnico: PedidoCompraProposto | None
    custo_estimado_reparo_centavos: int
    economia_estimada_centavos: int
    explicacao: str
    referencia_manual: ReferenciaTrechoManual | None = None
    conta_decisao: ContaDecisao | None = None


def parse_instante_utc(valor: str) -> datetime | None:
    if not valor.endswith("Z"):
        return None
    normalizado = f"{valor[:-1]}+00:00"
    try:
        instante = datetime.fromisoformat(normalizado)
    except ValueError:
        return None
    if instante.tzinfo is None or instante.utcoffset() is None:
        return None
    return instante.astimezone(UTC)


FUSO_OPERACIONAL_FABRICA = ZoneInfo("America/Sao_Paulo")


def _validate_instante_com_fuso(instante: datetime, nome: str) -> datetime:
    if instante.tzinfo is None or instante.utcoffset() is None:
        raise ValueError(f"{nome} deve incluir fuso horário.")
    return instante.astimezone(UTC)


def is_atendimento_domingo(
    oferta_tecnico: OfertaCatalogo,
    dia_parada_semana: int,
    instante_referencia: datetime | None = None,
    horas_ate_falha: int | None = None,
    fuso_operacional: tzinfo = FUSO_OPERACIONAL_FABRICA,
) -> bool:
    if oferta_tecnico.atendimento_em is None:
        return False
    instante = parse_instante_utc(oferta_tecnico.atendimento_em)
    if instante is None:
        return False
    if instante.astimezone(fuso_operacional).weekday() != dia_parada_semana:
        return False
    if instante_referencia is not None:
        referencia_utc = _validate_instante_com_fuso(instante_referencia, "instante_referencia")
        if instante < referencia_utc:
            return False
        if horas_ate_falha is not None and instante > referencia_utc + timedelta(hours=horas_ate_falha):
            return False
    return True


def is_diagnostico_sem_peca(laudo: LaudoDiagnostico) -> bool:
    return laudo.precisa_peca is False


def _is_inteiro_estrito(valor: object) -> bool:
    return isinstance(valor, int) and not isinstance(valor, bool)


def _calculate_prazo_horas(oferta_tecnico: OfertaCatalogo, referencia_utc: datetime) -> int:
    instante_atendimento = _get_instante_atendimento(oferta_tecnico, referencia_utc)
    if instante_atendimento is None:
        return oferta_tecnico.prazo_horas
    delta_segundos = int((instante_atendimento - referencia_utc).total_seconds())
    if delta_segundos <= 0:
        return 0
    return (delta_segundos + 3599) // 3600


def _is_oferta_valida(oferta: OfertaCatalogo, instante_referencia: datetime | None = None) -> bool:
    if (
        not _is_inteiro_estrito(oferta.preco_centavos)
        or not _is_inteiro_estrito(oferta.prazo_horas)
        or oferta.preco_centavos <= 0
        or oferta.prazo_horas < 0
    ):
        return False
    validade = parse_instante_utc(oferta.valida_ate)
    if validade is None:
        return False
    if oferta.tipo == "tecnico" and oferta.atendimento_em is None:
        return False
    if oferta.tipo in ("diagnostico", "peca") and oferta.atendimento_em is not None:
        return False
    atendimento: datetime | None = None
    if oferta.atendimento_em is not None:
        atendimento = parse_instante_utc(oferta.atendimento_em)
        if atendimento is None:
            return False
    if instante_referencia is not None:
        referencia_utc = _validate_instante_com_fuso(instante_referencia, "instante_referencia")
        if validade <= referencia_utc:
            return False
        if atendimento is not None and atendimento < referencia_utc:
            return False
    return True


def _build_pedido_proposto(
    *,
    empresa_id: str,
    maquina_id: str,
    chamado_id: str,
    oferta: OfertaCatalogo,
    tipo_item: str,
    causa_provavel: str,
    dias_ate_falha: int,
    referencia_manual: ReferenciaTrechoManual,
) -> PedidoCompraProposto:
    justificativa = build_justificativa_pedido(
        tipo_item=tipo_item,
        oferta_id=oferta.oferta_id,
        causa_provavel=causa_provavel,
        dias_ate_falha=dias_ate_falha,
        referencia_manual=referencia_manual,
        custo_item_centavos=oferta.preco_centavos,
    )
    return PedidoCompraProposto(
        empresa_id=empresa_id,
        maquina_id=maquina_id,
        chamado_id=chamado_id,
        fornecedor_id=oferta.fornecedor_id,
        oferta_id=oferta.oferta_id,
        justificativa=justificativa,
    )


def _get_instante_atendimento(
    oferta_tecnico: OfertaCatalogo,
    instante_referencia: datetime,
) -> datetime | None:
    referencia_utc = _validate_instante_com_fuso(instante_referencia, "instante_referencia")
    if oferta_tecnico.atendimento_em is None:
        return None
    instante = parse_instante_utc(oferta_tecnico.atendimento_em)
    if instante is None or instante < referencia_utc:
        return None
    return instante


def _is_peca_antes_do_atendimento(
    peca: OfertaCatalogo,
    tecnico: OfertaCatalogo,
    instante_referencia: datetime,
) -> bool:
    referencia_utc = _validate_instante_com_fuso(instante_referencia, "instante_referencia")
    instante_atendimento = _get_instante_atendimento(tecnico, referencia_utc)
    if instante_atendimento is None:
        return False
    instante_chegada_peca = referencia_utc + timedelta(hours=peca.prazo_horas)
    return instante_chegada_peca <= instante_atendimento


def _is_par_sequenciado_no_prazo(
    peca: OfertaCatalogo,
    tecnico: OfertaCatalogo,
    instante_referencia: datetime,
    horas_ate_falha: int,
) -> bool:
    referencia_utc = _validate_instante_com_fuso(instante_referencia, "instante_referencia")
    instante_chegada_peca = referencia_utc + timedelta(hours=peca.prazo_horas)
    instante_atendimento = _get_instante_atendimento(tecnico, referencia_utc)
    if instante_atendimento is None:
        return False
    instante_limite_falha = referencia_utc + timedelta(hours=horas_ate_falha)
    return instante_chegada_peca <= instante_atendimento <= instante_limite_falha


def evaluate_decisao_reparo(
    *,
    empresa_id: str,
    maquina_id: str,
    chamado_id: str,
    consulta_manual: ResultadoConsultaManual,
    laudo_diagnostico: LaudoDiagnostico,
    ofertas_disponiveis: Sequence[OfertaCatalogo],
    config_maquina: ConfigOperacionalMaquina,
    instante_referencia: datetime,
) -> PlanoDecisaoReparo:
    referencia_utc = _validate_instante_com_fuso(instante_referencia, "instante_referencia")

    trecho = consulta_manual.trecho
    if (
        not consulta_manual.confiavel
        or trecho is None
        or not math.isfinite(trecho.confianca)
        or trecho.confianca < config_maquina.confianca_minima_manual
    ):
        explicacao = build_explicacao_decisao(
            situacao="manual_inconclusivo",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=None,
            detalhe_extra=consulta_manual.motivo_incerteza,
        )
        return PlanoDecisaoReparo(
            acao="escalar_humano",
            situacao_identificada="manual_inconclusivo",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
        )

    referencia = ReferenciaTrechoManual(
        documento=trecho.documento,
        pagina=trecho.pagina,
    )

    if (
        not math.isfinite(laudo_diagnostico.confianca)
        or laudo_diagnostico.confianca < config_maquina.confianca_minima_diagnostico
        or laudo_diagnostico.dias_ate_falha < 0
    ):
        explicacao = build_explicacao_decisao(
            situacao="diagnostico_incerto",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
        )
        return PlanoDecisaoReparo(
            acao="escalar_humano",
            situacao_identificada="diagnostico_incerto",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
            referencia_manual=referencia,
        )

    if is_diagnostico_sem_peca(laudo_diagnostico):
        if laudo_diagnostico.codigo_peca is not None:
            explicacao = build_explicacao_decisao(
                situacao="diagnostico_incerto",
                causa_provavel=laudo_diagnostico.causa_provavel,
                dias_ate_falha=laudo_diagnostico.dias_ate_falha,
                referencia_manual=referencia,
                detalhe_extra="indicou que não precisa de peça, mas informou código de peça",
            )
            return PlanoDecisaoReparo(
                acao="escalar_humano",
                situacao_identificada="diagnostico_incerto",
                pedido_peca=None,
                pedido_tecnico=None,
                custo_estimado_reparo_centavos=0,
                economia_estimada_centavos=0,
                explicacao=explicacao,
                referencia_manual=referencia,
            )
        explicacao = build_explicacao_decisao(
            situacao="ajuste_interno_sem_peca",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
        )
        return PlanoDecisaoReparo(
            acao="dispensar_compra",
            situacao_identificada="ajuste_interno_sem_peca",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
            referencia_manual=referencia,
        )

    codigo_peca_necessario = laudo_diagnostico.codigo_peca
    if codigo_peca_necessario is None or codigo_peca_necessario.strip() == "":
        explicacao = build_explicacao_decisao(
            situacao="diagnostico_incerto",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
            detalhe_extra="indica necessidade de peça, mas não informou o código da peça",
        )
        return PlanoDecisaoReparo(
            acao="escalar_humano",
            situacao_identificada="diagnostico_incerto",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
            referencia_manual=referencia,
        )

    if codigo_peca_necessario not in trecho.codigos_peca_citados:
        explicacao = build_explicacao_decisao(
            situacao="diagnostico_incerto",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
            detalhe_extra=f"cita a peça '{codigo_peca_necessario}', não indicada nesse trecho do manual",
        )
        return PlanoDecisaoReparo(
            acao="escalar_humano",
            situacao_identificada="diagnostico_incerto",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
            referencia_manual=referencia,
        )

    ofertas_peca = [
        oferta
        for oferta in ofertas_disponiveis
        if _is_oferta_valida(oferta, referencia_utc)
        and oferta.tipo == "peca"
        and oferta.codigo_peca == codigo_peca_necessario
    ]
    ofertas_tecnico = [
        oferta
        for oferta in ofertas_disponiveis
        if _is_oferta_valida(oferta, referencia_utc) and oferta.tipo == "tecnico"
    ]

    if not ofertas_peca or not ofertas_tecnico:
        detalhe = f"peça '{codigo_peca_necessario}' sem par completo de ofertas válidas"
        explicacao = build_explicacao_decisao(
            situacao="sem_oferta_compativel",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
            detalhe_extra=detalhe,
        )
        return PlanoDecisaoReparo(
            acao="escalar_humano",
            situacao_identificada="sem_oferta_compativel",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
            referencia_manual=referencia,
        )

    pares_ordenados = [
        (peca, tecnico)
        for peca in ofertas_peca
        for tecnico in ofertas_tecnico
        if _is_peca_antes_do_atendimento(peca, tecnico, referencia_utc)
    ]
    if not pares_ordenados:
        explicacao = build_explicacao_decisao(
            situacao="sem_oferta_compativel",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
            detalhe_extra="toda combinação disponível agenda o técnico antes da chegada da peça",
        )
        return PlanoDecisaoReparo(
            acao="escalar_humano",
            situacao_identificada="sem_oferta_compativel",
            pedido_peca=None,
            pedido_tecnico=None,
            custo_estimado_reparo_centavos=0,
            economia_estimada_centavos=0,
            explicacao=explicacao,
            referencia_manual=referencia,
        )

    horas_ate_falha = laudo_diagnostico.dias_ate_falha * 24
    custo_quebra_nao_planejada = config_maquina.horas_parada_sem_antecipacao * config_maquina.custo_hora_parada_centavos

    if horas_ate_falha >= config_maquina.horas_ate_proxima_parada_domingo:
        pares_domingo = [
            (peca, tecnico)
            for peca, tecnico in pares_ordenados
            if is_atendimento_domingo(
                tecnico,
                config_maquina.dia_parada_programada_semana,
                instante_referencia=referencia_utc,
                horas_ate_falha=horas_ate_falha,
            )
            and _is_par_sequenciado_no_prazo(peca, tecnico, referencia_utc, horas_ate_falha)
        ]
        if pares_domingo:
            peca_escolhida, tecnico_escolhido = min(
                pares_domingo,
                key=lambda par: (
                    par[0].preco_centavos + par[1].preco_centavos,
                    par[0].prazo_horas + par[1].prazo_horas,
                    par[0].oferta_id,
                    par[1].oferta_id,
                ),
            )
            custo_parada_domingo = 0
            custo_reparo = peca_escolhida.preco_centavos + tecnico_escolhido.preco_centavos
            economia = max(0, custo_quebra_nao_planejada - (custo_parada_domingo + custo_reparo))
            conta_domingo = ContaDecisao(
                custo_parada_centavos=custo_parada_domingo,
                custo_reparo_centavos=custo_reparo,
                prazo_horas=_calculate_prazo_horas(tecnico_escolhido, referencia_utc),
            )
            situacao: SituacaoDecisao = "falha_com_janela_domingo"
            return PlanoDecisaoReparo(
                acao="comprar_reparo",
                situacao_identificada=situacao,
                pedido_peca=_build_pedido_proposto(
                    empresa_id=empresa_id,
                    maquina_id=maquina_id,
                    chamado_id=chamado_id,
                    oferta=peca_escolhida,
                    tipo_item="peça",
                    causa_provavel=laudo_diagnostico.causa_provavel,
                    dias_ate_falha=laudo_diagnostico.dias_ate_falha,
                    referencia_manual=referencia,
                ),
                pedido_tecnico=_build_pedido_proposto(
                    empresa_id=empresa_id,
                    maquina_id=maquina_id,
                    chamado_id=chamado_id,
                    oferta=tecnico_escolhido,
                    tipo_item="serviço técnico",
                    causa_provavel=laudo_diagnostico.causa_provavel,
                    dias_ate_falha=laudo_diagnostico.dias_ate_falha,
                    referencia_manual=referencia,
                ),
                custo_estimado_reparo_centavos=custo_reparo,
                economia_estimada_centavos=economia,
                explicacao=build_explicacao_decisao(
                    situacao=situacao,
                    causa_provavel=laudo_diagnostico.causa_provavel,
                    dias_ate_falha=laudo_diagnostico.dias_ate_falha,
                    referencia_manual=referencia,
                    custo_peca_centavos=peca_escolhida.preco_centavos,
                    custo_tecnico_centavos=tecnico_escolhido.preco_centavos,
                    custo_quebra_centavos=custo_quebra_nao_planejada,
                    economia_centavos=economia,
                    oferta_peca_id=peca_escolhida.oferta_id,
                    oferta_tecnico_id=tecnico_escolhido.oferta_id,
                ),
                referencia_manual=referencia,
                conta_decisao=conta_domingo,
            )

    custo_parada_planejada = config_maquina.horas_parada_reparo_planejado * config_maquina.custo_hora_parada_centavos

    melhor_par: tuple[OfertaCatalogo, OfertaCatalogo, int, int, int, bool] | None = None
    alguma_chega_a_tempo = False
    for peca, tecnico in pares_ordenados:
        chega_a_tempo = _is_par_sequenciado_no_prazo(peca, tecnico, referencia_utc, horas_ate_falha)
        if chega_a_tempo:
            alguma_chega_a_tempo = True
        custo_parada = custo_parada_planejada if chega_a_tempo else custo_quebra_nao_planejada
        custo_reparo_par = peca.preco_centavos + tecnico.preco_centavos
        custo_total_par = custo_parada + custo_reparo_par
        candidato = (
            peca,
            tecnico,
            custo_total_par,
            custo_reparo_par,
            custo_parada,
            chega_a_tempo,
        )
        if melhor_par is None or (
            candidato[2],
            candidato[3],
            candidato[0].oferta_id,
            candidato[1].oferta_id,
        ) < (
            melhor_par[2],
            melhor_par[3],
            melhor_par[0].oferta_id,
            melhor_par[1].oferta_id,
        ):
            melhor_par = candidato

    assert melhor_par is not None
    peca_escolhida, tecnico_escolhido, custo_total, custo_reparo, custo_parada_escolhido, chega_a_tempo = melhor_par
    economia = max(0, custo_quebra_nao_planejada - custo_total)
    conta = ContaDecisao(
        custo_parada_centavos=custo_parada_escolhido,
        custo_reparo_centavos=custo_reparo,
        prazo_horas=_calculate_prazo_horas(tecnico_escolhido, referencia_utc),
    )
    situacao = "falha_urgente_expresso" if chega_a_tempo else "falha_urgente_comum"

    detalhe_comum: str | None = None
    if situacao == "falha_urgente_comum" and not alguma_chega_a_tempo:
        detalhe_comum = "nenhuma oferta chega antes da falha prevista; selecionada opção de menor custo total"

    return PlanoDecisaoReparo(
        acao="comprar_reparo",
        situacao_identificada=situacao,
        pedido_peca=_build_pedido_proposto(
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            chamado_id=chamado_id,
            oferta=peca_escolhida,
            tipo_item="peça",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
        ),
        pedido_tecnico=_build_pedido_proposto(
            empresa_id=empresa_id,
            maquina_id=maquina_id,
            chamado_id=chamado_id,
            oferta=tecnico_escolhido,
            tipo_item="serviço técnico",
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
        ),
        custo_estimado_reparo_centavos=custo_reparo,
        economia_estimada_centavos=economia,
        explicacao=build_explicacao_decisao(
            situacao=situacao,
            causa_provavel=laudo_diagnostico.causa_provavel,
            dias_ate_falha=laudo_diagnostico.dias_ate_falha,
            referencia_manual=referencia,
            custo_peca_centavos=peca_escolhida.preco_centavos,
            custo_tecnico_centavos=tecnico_escolhido.preco_centavos,
            custo_quebra_centavos=custo_quebra_nao_planejada,
            economia_centavos=economia,
            oferta_peca_id=peca_escolhida.oferta_id,
            oferta_tecnico_id=tecnico_escolhido.oferta_id,
            detalhe_extra=detalhe_comum,
        ),
        referencia_manual=referencia,
        conta_decisao=conta,
    )
