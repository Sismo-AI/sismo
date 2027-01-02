from datetime import UTC, datetime

import pytest

from sismo_agente.decisao import (
    ConfigOperacionalMaquina,
    LaudoDiagnostico,
    OfertaCatalogo,
    evaluate_decisao_reparo,
    format_centavos_brl,
    get_config_maquina,
    is_atendimento_domingo,
    is_diagnostico_sem_peca,
    parse_instante_utc,
    truncate_texto_auditoria,
)
from sismo_agente.tipos import ResultadoConsultaManual, TrechoManualRecuperado

CHAVES_PROIBIDAS_PEDIDO = {
    "valorCentavos",
    "destinatario",
    "payTo",
    "chaveCompra",
    "autorizacaoId",
}
CHAVES_EXATAS_PEDIDO = {
    "empresaId",
    "maquinaId",
    "chamadoId",
    "fornecedorId",
    "ofertaId",
    "justificativa",
}
AGORA_UTC = datetime(2026, 12, 30, 12, 0, tzinfo=UTC)
DOMINGO_UTC = "2027-01-03T10:00:00Z"
SEGUNDA_UTC = "2027-01-04T10:00:00Z"
URGENTE_UTC = "2026-12-31T00:00:00Z"
VALIDA_ATE_UTC = "2027-01-10T23:59:59Z"


def _make_consulta_manual(
    *,
    pagina: int = 12,
    confianca: float = 0.90,
    confiavel: bool = True,
    documento: str = "manual-m204.pdf",
    codigos_peca_citados: tuple[str, ...] = ("ROL-6205",),
) -> ResultadoConsultaManual:
    trecho = TrechoManualRecuperado(
        documento=documento,
        pagina=pagina,
        titulo_secao="Rolamento do eixo principal",
        texto="Desgaste de rolamento 6205 requer substituição planejada.",
        confianca=confianca,
        codigos_peca_citados=codigos_peca_citados,
    )
    return ResultadoConsultaManual(
        encontrado=True,
        confiavel=confiavel,
        trecho=trecho,
        motivo_incerteza=None if confiavel else "pontuação insuficiente",
    )


def _make_ofertas_padrao() -> list[OfertaCatalogo]:
    return [
        OfertaCatalogo(
            oferta_id="ofe-peca-01",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento 6205 entrega padrão",
            preco_centavos=280_000,
            prazo_horas=48,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-peca-exp-01",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento 6205 frete expresso",
            preco_centavos=360_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-peca-99",
            fornecedor_id="forn-pecas-02",
            tipo="peca",
            descricao="Conjunto estator Classe F M-204",
            preco_centavos=900_000,
            prazo_horas=24,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="CJ-EST-M204",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-01",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Manutenção programada sem citar dia",
            preco_centavos=105_000,
            prazo_horas=72,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em=DOMINGO_UTC,
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-urg-01",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Plantão emergencial domingo falso",
            preco_centavos=140_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em=URGENTE_UTC,
        ),
    ]


def _assert_limites_texto(texto: str) -> None:
    assert 1 <= len(texto) <= 500


def _assert_pedido_limpo(pedido_dict: dict[str, str]) -> None:
    assert set(pedido_dict.keys()) == CHAVES_EXATAS_PEDIDO
    assert not (set(pedido_dict.keys()) & CHAVES_PROIBIDAS_PEDIDO)
    _assert_limites_texto(pedido_dict["justificativa"])


def test_get_config_maquina_conhecida_e_desconhecida() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None
    assert config.custo_hora_parada_centavos == 800_000
    assert config.dia_parada_programada_semana == 6
    assert get_config_maquina("maq-inexistente") is None


def test_falha_em_5_dias_escolhe_parada_de_domingo() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-001",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="desgaste do rolamento principal",
            confianca=0.91,
            dias_ate_falha=5,
            codigo_peca="ROL-6205",
            precisa_peca=True,
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )

    assert plano.acao == "comprar_reparo"
    assert plano.situacao_identificada == "falha_com_janela_domingo"
    assert plano.pedido_peca is not None
    assert plano.pedido_tecnico is not None
    assert plano.pedido_peca.oferta_id == "ofe-peca-01"
    assert plano.pedido_tecnico.oferta_id == "ofe-tec-01"
    assert plano.custo_estimado_reparo_centavos == 385_000
    assert plano.economia_estimada_centavos == 6_015_000
    assert plano.conta_decisao is not None
    assert plano.conta_decisao.to_dict() == {
        "custoParadaCentavos": 0,
        "custoReparoCentavos": 385_000,
        "prazoHoras": 94,
    }
    assert "manual-m204.pdf, pág. 12" in plano.explicacao
    _assert_limites_texto(plano.explicacao)
    _assert_pedido_limpo(plano.pedido_peca.to_dict())
    _assert_pedido_limpo(plano.pedido_tecnico.to_dict())


def test_is_atendimento_domingo_ignora_descricao() -> None:
    oferta_domingo = OfertaCatalogo(
        oferta_id="ofe-tec-01",
        fornecedor_id="forn-tec-01",
        tipo="tecnico",
        descricao="texto generico sem dia",
        preco_centavos=105_000,
        prazo_horas=72,
        valida_ate=VALIDA_ATE_UTC,
        atendimento_em=DOMINGO_UTC,
    )
    oferta_segunda_enganosa = OfertaCatalogo(
        oferta_id="ofe-tec-02",
        fornecedor_id="forn-tec-01",
        tipo="tecnico",
        descricao="atendimento no domingo garantido",
        preco_centavos=100_000,
        prazo_horas=72,
        valida_ate=VALIDA_ATE_UTC,
        atendimento_em=SEGUNDA_UTC,
    )
    oferta_sem_data = OfertaCatalogo(
        oferta_id="ofe-tec-03",
        fornecedor_id="forn-tec-01",
        tipo="tecnico",
        descricao="domingo",
        preco_centavos=90_000,
        prazo_horas=72,
        valida_ate=VALIDA_ATE_UTC,
    )

    assert is_atendimento_domingo(oferta_domingo, 6) is True
    assert is_atendimento_domingo(oferta_segunda_enganosa, 6) is False
    assert is_atendimento_domingo(oferta_sem_data, 6) is False


def test_falha_em_1_dia_escolhe_expresso_quando_parada_custa_mais() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-002",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="trinca severa no rolamento 6205",
            confianca=0.88,
            dias_ate_falha=1,
            codigo_peca="ROL-6205",
            precisa_peca=True,
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )

    assert plano.acao == "comprar_reparo"
    assert plano.situacao_identificada == "falha_urgente_expresso"
    assert plano.pedido_peca is not None
    assert plano.pedido_tecnico is not None
    assert plano.pedido_peca.oferta_id == "ofe-peca-exp-01"
    assert plano.pedido_tecnico.oferta_id == "ofe-tec-urg-01"
    assert plano.custo_estimado_reparo_centavos == 500_000
    assert plano.economia_estimada_centavos == 5_100_000
    assert plano.conta_decisao is not None
    assert plano.conta_decisao.to_dict() == {
        "custoParadaCentavos": 800_000,
        "custoReparoCentavos": 500_000,
        "prazoHoras": 12,
    }
    _assert_limites_texto(plano.explicacao)
    _assert_pedido_limpo(plano.pedido_peca.to_dict())
    _assert_pedido_limpo(plano.pedido_tecnico.to_dict())


def test_falha_em_1_dia_maquina_barata_escolhe_frete_comum() -> None:
    config_barata = ConfigOperacionalMaquina(
        maquina_id="maq-secundaria",
        custo_hora_parada_centavos=5_000,
    )

    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-secundaria",
        chamado_id="cha-003",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="desgaste do rolamento 6205",
            confianca=0.85,
            dias_ate_falha=1,
            codigo_peca="ROL-6205",
            precisa_peca=True,
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config_barata,
        instante_referencia=AGORA_UTC,
    )

    assert plano.acao == "comprar_reparo"
    assert plano.situacao_identificada == "falha_urgente_comum"
    assert plano.pedido_peca is not None
    assert plano.pedido_tecnico is not None
    assert plano.pedido_peca.oferta_id == "ofe-peca-01"
    assert plano.pedido_tecnico.oferta_id == "ofe-tec-01"
    assert plano.custo_estimado_reparo_centavos == 385_000
    assert plano.conta_decisao is not None
    assert plano.conta_decisao.custo_parada_centavos == 40_000
    assert plano.conta_decisao.custo_reparo_centavos == 385_000
    assert "adicional expresso supera o custo" in plano.explicacao
    assert "nenhuma oferta chega" not in plano.explicacao
    _assert_limites_texto(plano.explicacao)


def test_parafuso_solto_e_rampa_transitoria_dispensam_compra() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano_parafuso = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-004",
        consulta_manual=_make_consulta_manual(pagina=5, codigos_peca_citados=()),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="parafuso de base solto, reaperto 85 N·m",
            confianca=0.92,
            dias_ate_falha=7,
            precisa_peca=False,
            codigo_peca=None,
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )

    assert plano_parafuso.acao == "dispensar_compra"
    assert plano_parafuso.situacao_identificada == "ajuste_interno_sem_peca"
    assert plano_parafuso.pedido_peca is None
    assert plano_parafuso.pedido_tecnico is None
    assert plano_parafuso.conta_decisao is None
    _assert_limites_texto(plano_parafuso.explicacao)

    laudo_rampa = LaudoDiagnostico(
        causa_provavel="pico transitório de rampa ISO 20816-3",
        confianca=0.90,
        dias_ate_falha=10,
        precisa_peca=False,
        codigo_peca=None,
    )
    assert is_diagnostico_sem_peca(laudo_rampa) is True

    plano_rampa = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-005",
        consulta_manual=_make_consulta_manual(pagina=8, codigos_peca_citados=()),
        laudo_diagnostico=laudo_rampa,
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )

    assert plano_rampa.acao == "dispensar_compra"
    assert plano_rampa.situacao_identificada == "ajuste_interno_sem_peca"
    assert plano_rampa.pedido_peca is None
    assert plano_rampa.pedido_tecnico is None
    assert plano_rampa.conta_decisao is None
    assert "pág. 8" in plano_rampa.explicacao
    _assert_limites_texto(plano_rampa.explicacao)

    plano_contraditorio = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-005b",
        consulta_manual=_make_consulta_manual(pagina=8, codigos_peca_citados=()),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="pico transitório",
            confianca=0.90,
            dias_ate_falha=10,
            precisa_peca=False,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_contraditorio.acao == "escalar_humano"
    assert plano_contraditorio.situacao_identificada == "diagnostico_incerto"
    assert plano_contraditorio.conta_decisao is None
    assert "não precisa de peça" in plano_contraditorio.explicacao


def test_falha_estator_classe_f_seleciona_peca_cara_sem_conhecer_limite() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-006",
        consulta_manual=_make_consulta_manual(pagina=14, codigos_peca_citados=("CJ-EST-M204",)),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="superaquecimento no estator Classe F",
            confianca=0.89,
            dias_ate_falha=2,
            codigo_peca="CJ-EST-M204",
            precisa_peca=True,
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )

    assert plano.acao == "comprar_reparo"
    assert plano.pedido_peca is not None
    assert plano.pedido_tecnico is not None
    assert plano.pedido_peca.oferta_id == "ofe-peca-99"
    assert plano.pedido_peca.fornecedor_id == "forn-pecas-02"
    assert plano.conta_decisao is not None
    assert plano.conta_decisao.custo_reparo_centavos == 900_000 + 105_000
    assert plano.conta_decisao.custo_parada_centavos == 6_400_000
    assert plano.conta_decisao.prazo_horas == 94
    _assert_pedido_limpo(plano.pedido_peca.to_dict())
    _assert_pedido_limpo(plano.pedido_tecnico.to_dict())
    _assert_limites_texto(plano.explicacao)


def test_diagnostico_incerto_e_manual_inconclusivo_escalam_humano() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano_manual = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-007",
        consulta_manual=_make_consulta_manual(confianca=0.40, confiavel=False),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="ruído indefinido",
            confianca=0.90,
            dias_ate_falha=3,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_manual.acao == "escalar_humano"
    assert plano_manual.situacao_identificada == "manual_inconclusivo"
    assert plano_manual.pedido_peca is None
    assert plano_manual.pedido_tecnico is None
    _assert_limites_texto(plano_manual.explicacao)

    plano_diag = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-008",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="vibração de causa incerta",
            confianca=0.42,
            dias_ate_falha=3,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_diag.acao == "escalar_humano"
    assert plano_diag.situacao_identificada == "diagnostico_incerto"
    assert plano_diag.pedido_peca is None
    assert plano_diag.pedido_tecnico is None
    _assert_limites_texto(plano_diag.explicacao)

    plano_nan = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-009",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="vibração inválida",
            confianca=float("nan"),
            dias_ate_falha=3,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_nan.acao == "escalar_humano"
    assert plano_nan.situacao_identificada == "diagnostico_incerto"


def test_oferta_estator_sem_override_preserva_contexto_e_campos() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano_bloqueado = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-010",
        consulta_manual=_make_consulta_manual(confianca=0.20, confiavel=False),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="superaquecimento",
            confianca=0.90,
            dias_ate_falha=2,
            precisa_peca=True,
            codigo_peca="CJ-EST-M204",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_bloqueado.acao == "escalar_humano"
    assert plano_bloqueado.pedido_peca is None

    plano_estator = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-011",
        consulta_manual=_make_consulta_manual(pagina=14, codigos_peca_citados=("CJ-EST-M204",)),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="superaquecimento no estator Classe F",
            confianca=0.92,
            dias_ate_falha=2,
            precisa_peca=True,
            codigo_peca="CJ-EST-M204",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_estator.acao == "comprar_reparo"
    assert plano_estator.pedido_peca is not None
    assert plano_estator.pedido_tecnico is not None
    dados_peca = plano_estator.pedido_peca.to_dict()
    assert dados_peca["empresaId"] == "emp-fabrica-01"
    assert dados_peca["maquinaId"] == "maq-m204"
    assert dados_peca["chamadoId"] == "cha-011"
    assert dados_peca["ofertaId"] == "ofe-peca-99"
    _assert_pedido_limpo(dados_peca)
    _assert_pedido_limpo(plano_estator.pedido_tecnico.to_dict())
    _assert_limites_texto(plano_estator.explicacao)


def test_sem_oferta_compativel_escala_humano() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano_sem_peca = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-013",
        consulta_manual=_make_consulta_manual(pagina=12, codigos_peca_citados=("PECA-INEXISTENTE",)),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="falha desconhecida",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="PECA-INEXISTENTE",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_sem_peca.acao == "escalar_humano"
    assert plano_sem_peca.situacao_identificada == "sem_oferta_compativel"
    _assert_limites_texto(plano_sem_peca.explicacao)


def test_formatadores_e_parse_instante_utc() -> None:
    assert format_centavos_brl(0) == "R$ 0,00"
    assert format_centavos_brl(280_000) == "R$ 2.800,00"
    assert format_centavos_brl(6_400_000) == "R$ 64.000,00"
    assert format_centavos_brl(-1_050) == "-R$ 10,50"

    assert len(truncate_texto_auditoria("a" * 700)) == 500
    assert truncate_texto_auditoria("a" * 700).endswith("...")
    assert truncate_texto_auditoria("   ") != ""

    assert parse_instante_utc("2027-01-03T10:00:00Z") is not None
    assert parse_instante_utc("2027-01-03T10:00:00+00:00") is None
    assert parse_instante_utc("invalido") is None


def test_precisa_peca_true_sem_codigo_escala_humano() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    laudo = LaudoDiagnostico(
        causa_provavel="rolamento travado",
        confianca=0.92,
        dias_ate_falha=1,
        codigo_peca=None,
        precisa_peca=True,
    )
    assert is_diagnostico_sem_peca(laudo) is False

    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-014",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=laudo,
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano.acao == "escalar_humano"
    assert plano.situacao_identificada == "diagnostico_incerto"
    assert "confiança abaixo do mínimo" not in plano.explicacao
    assert "não informou o código da peça" in plano.explicacao
    assert plano.pedido_peca is None
    assert plano.pedido_tecnico is None
    assert plano.referencia_manual is not None
    _assert_limites_texto(plano.explicacao)


def test_oferta_expirada_e_domingo_fora_da_janela_sao_descartados() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None
    agora = datetime(2026, 12, 30, 12, 0, tzinfo=UTC)

    ofertas = [
        OfertaCatalogo(
            oferta_id="ofe-peca-vencida",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento vencido",
            preco_centavos=100_000,
            prazo_horas=12,
            valida_ate="2026-12-29T23:59:59Z",
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-passado",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico domingo passado",
            preco_centavos=100_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="2026-12-27T10:00:00Z",
        ),
    ]
    assert is_atendimento_domingo(ofertas[1], 6, instante_referencia=agora, horas_ate_falha=120) is False

    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-015",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="desgaste rolamento",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas,
        config_maquina=config,
        instante_referencia=agora,
    )
    assert plano.acao == "escalar_humano"
    assert plano.situacao_identificada == "sem_oferta_compativel"

    oferta_domingo_valido = OfertaCatalogo(
        oferta_id="ofe-tec-ok",
        fornecedor_id="forn-tec-01",
        tipo="tecnico",
        descricao="Técnico domingo futuro",
        preco_centavos=105_000,
        prazo_horas=72,
        valida_ate=VALIDA_ATE_UTC,
        atendimento_em=DOMINGO_UTC,
    )
    assert is_atendimento_domingo(oferta_domingo_valido, 6, instante_referencia=agora, horas_ate_falha=120) is True
    assert is_atendimento_domingo(oferta_domingo_valido, 6, instante_referencia=agora, horas_ate_falha=48) is False


def test_bordas_config_truncamento_e_nenhuma_oferta_a_tempo() -> None:
    with pytest.raises(ValueError):
        ConfigOperacionalMaquina(
            maquina_id="maq-invalida",
            custo_hora_parada_centavos=800_000,
            confianca_minima_diagnostico=float("nan"),
        )
    with pytest.raises(ValueError):
        truncate_texto_auditoria("texto", limite=0)

    config = get_config_maquina("maq-m204")
    assert config is not None

    plano_sem_tempo = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-016",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="falha imediata",
            confianca=0.90,
            dias_ate_falha=0,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_sem_tempo.acao == "comprar_reparo"
    assert plano_sem_tempo.situacao_identificada == "falha_urgente_comum"
    assert "nenhuma oferta chega antes da falha prevista" in plano_sem_tempo.explicacao
    assert "adicional expresso" not in plano_sem_tempo.explicacao
    _assert_limites_texto(plano_sem_tempo.explicacao)

    plano_manual_nan = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-017",
        consulta_manual=_make_consulta_manual(confianca=float("nan"), confiavel=True),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="falha",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_manual_nan.acao == "escalar_humano"
    assert plano_manual_nan.situacao_identificada == "manual_inconclusivo"


def test_peca_divergente_do_manual_escala_humano() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    plano_divergente = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-018",
        consulta_manual=_make_consulta_manual(pagina=12, codigos_peca_citados=("ROL-6205",)),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="estator",
            confianca=0.92,
            dias_ate_falha=3,
            precisa_peca=True,
            codigo_peca="CJ-EST-M204",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_divergente.acao == "escalar_humano"
    assert plano_divergente.situacao_identificada == "diagnostico_incerto"
    assert "não indicada nesse trecho do manual" in plano_divergente.explicacao

    plano_pagina_sem_peca = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-019",
        consulta_manual=_make_consulta_manual(pagina=8, codigos_peca_citados=()),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="parafuso",
            confianca=0.92,
            dias_ate_falha=3,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=_make_ofertas_padrao(),
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_pagina_sem_peca.acao == "escalar_humano"
    assert plano_pagina_sem_peca.situacao_identificada == "diagnostico_incerto"


def test_sequenciamento_peca_antes_do_tecnico_e_texto_neutro() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    ofertas_desalinhadas = [
        OfertaCatalogo(
            oferta_id="ofe-peca-01",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento 48h",
            preco_centavos=280_000,
            prazo_horas=48,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-cedo",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico 12h antes da peça",
            preco_centavos=100_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em=URGENTE_UTC,
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-tarde",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico 18 dias depois",
            preco_centavos=100_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="2027-01-17T10:00:00Z",
        ),
    ]
    plano_fora_ordem = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-020",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=3,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_desalinhadas,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_fora_ordem.situacao_identificada == "falha_urgente_comum"
    assert plano_fora_ordem.pedido_tecnico is not None
    assert plano_fora_ordem.pedido_tecnico.oferta_id == "ofe-tec-tarde"
    assert "nenhuma oferta chega antes da falha prevista" in plano_fora_ordem.explicacao

    ofertas_comuns_sem_domingo = [
        OfertaCatalogo(
            oferta_id="ofe-peca-01",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento padrão",
            preco_centavos=280_000,
            prazo_horas=48,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-01",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico agendado",
            preco_centavos=105_000,
            prazo_horas=72,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="2027-01-02T12:00:00Z",
        ),
    ]
    plano_neutro = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-021",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_comuns_sem_domingo,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_neutro.acao == "comprar_reparo"
    assert "Atendimento expresso" not in plano_neutro.explicacao
    assert "Reparo antes da falha" in plano_neutro.explicacao
    _assert_limites_texto(plano_neutro.explicacao)

    ofertas_domingo_peca_tarde = [
        OfertaCatalogo(
            oferta_id="ofe-peca-tarde",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Peça chega segunda 00h",
            preco_centavos=280_000,
            prazo_horas=108,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-dom",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico domingo 10h",
            preco_centavos=105_000,
            prazo_horas=120,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em=DOMINGO_UTC,
        ),
    ]
    plano_dom_invalido = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-022",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_domingo_peca_tarde,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_dom_invalido.acao == "escalar_humano"
    assert plano_dom_invalido.situacao_identificada == "sem_oferta_compativel"
    assert "antes da chegada da peça" in plano_dom_invalido.explicacao
    assert "nenhuma oferta chega antes da falha prevista" not in plano_dom_invalido.explicacao


def test_nunca_agenda_tecnico_antes_da_peca() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    ofertas_so_antes_da_peca = [
        OfertaCatalogo(
            oferta_id="ofe-peca-48h",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento 48h",
            preco_centavos=280_000,
            prazo_horas=48,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-24h",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico 31/12 12h",
            preco_centavos=105_000,
            prazo_horas=24,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="2026-12-31T12:00:00Z",
        ),
    ]
    plano_escala = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-024",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_so_antes_da_peca,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_escala.acao == "escalar_humano"
    assert plano_escala.situacao_identificada == "sem_oferta_compativel"
    assert "antes da chegada da peça" in plano_escala.explicacao
    assert "nenhuma oferta chega antes da falha prevista" not in plano_escala.explicacao
    _assert_limites_texto(plano_escala.explicacao)

    ofertas_um_antes_um_depois = [
        OfertaCatalogo(
            oferta_id="ofe-peca-48h",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento 48h",
            preco_centavos=280_000,
            prazo_horas=48,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-12h-barato",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico 12h antes da peça",
            preco_centavos=90_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em=URGENTE_UTC,
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-72h-depois",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico 72h após a peça",
            preco_centavos=105_000,
            prazo_horas=72,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="2027-01-02T12:00:00Z",
        ),
    ]
    plano_ordenado = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-025",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=1,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_um_antes_um_depois,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano_ordenado.acao == "comprar_reparo"
    assert plano_ordenado.pedido_tecnico is not None
    assert plano_ordenado.pedido_tecnico.oferta_id == "ofe-tec-72h-depois"


def test_fuso_brasilia_no_domingo_e_rejeicao_atendimento_invalido() -> None:
    oferta_domingo_noite_brt = OfertaCatalogo(
        oferta_id="ofe-tec-dom-brt",
        fornecedor_id="forn-tec-01",
        tipo="tecnico",
        descricao="Domingo 22h BRT",
        preco_centavos=105_000,
        prazo_horas=72,
        valida_ate=VALIDA_ATE_UTC,
        atendimento_em="2027-01-04T01:00:00Z",
    )
    oferta_sabado_noite_brt = OfertaCatalogo(
        oferta_id="ofe-tec-sab-brt",
        fornecedor_id="forn-tec-01",
        tipo="tecnico",
        descricao="Sábado 22h BRT",
        preco_centavos=105_000,
        prazo_horas=72,
        valida_ate=VALIDA_ATE_UTC,
        atendimento_em="2027-01-03T01:00:00Z",
    )
    assert is_atendimento_domingo(oferta_domingo_noite_brt, 6) is True
    assert is_atendimento_domingo(oferta_sabado_noite_brt, 6) is False

    with pytest.raises(ValueError):
        is_atendimento_domingo(oferta_domingo_noite_brt, 6, instante_referencia=datetime(2026, 12, 30, 12, 0))

    with pytest.raises(ValueError):
        ConfigOperacionalMaquina(
            maquina_id="maq-bool",
            custo_hora_parada_centavos=True,
        )

    config = get_config_maquina("maq-m204")
    assert config is not None

    ofertas_com_tecnico_invalido = [
        OfertaCatalogo(
            oferta_id="ofe-peca-01",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Rolamento padrão",
            preco_centavos=280_000,
            prazo_horas=48,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-passado",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico no passado barato",
            preco_centavos=10_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="2026-12-20T10:00:00Z",
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-invalido",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico data inválida barato",
            preco_centavos=5_000,
            prazo_horas=12,
            valida_ate=VALIDA_ATE_UTC,
            atendimento_em="nao-e-data",
        ),
    ]
    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-023",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=1,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_com_tecnico_invalido,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano.acao == "escalar_humano"
    assert plano.situacao_identificada == "sem_oferta_compativel"


def test_rejeita_tecnico_sem_atendimento_em_e_peca_com_atendimento_em() -> None:
    config = get_config_maquina("maq-m204")
    assert config is not None

    ofertas_invalidas = [
        OfertaCatalogo(
            oferta_id="ofe-peca-com-data",
            fornecedor_id="forn-pecas-01",
            tipo="peca",
            descricao="Peça com atendimentoEm indevido",
            preco_centavos=280_000,
            prazo_horas=24,
            valida_ate=VALIDA_ATE_UTC,
            codigo_peca="ROL-6205",
            atendimento_em=DOMINGO_UTC,
        ),
        OfertaCatalogo(
            oferta_id="ofe-tec-sem-data",
            fornecedor_id="forn-tec-01",
            tipo="tecnico",
            descricao="Técnico sem atendimentoEm",
            preco_centavos=105_000,
            prazo_horas=24,
            valida_ate=VALIDA_ATE_UTC,
        ),
    ]
    plano = evaluate_decisao_reparo(
        empresa_id="emp-fabrica-01",
        maquina_id="maq-m204",
        chamado_id="cha-026",
        consulta_manual=_make_consulta_manual(pagina=12),
        laudo_diagnostico=LaudoDiagnostico(
            causa_provavel="rolamento",
            confianca=0.90,
            dias_ate_falha=5,
            precisa_peca=True,
            codigo_peca="ROL-6205",
        ),
        ofertas_disponiveis=ofertas_invalidas,
        config_maquina=config,
        instante_referencia=AGORA_UTC,
    )
    assert plano.acao == "escalar_humano"
    assert plano.situacao_identificada == "sem_oferta_compativel"
    assert plano.conta_decisao is None
