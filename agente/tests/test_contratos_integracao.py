import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from sismo_agente.clientes.portas import (
    DIR_SCHEMAS,
    format_instante_utc_ms,
    validate_payload_contrato,
)

RAIZ_REPO = Path(__file__).resolve().parents[2]
DIR_CONTRATOS_SCHEMAS = RAIZ_REPO / "contratos" / "schemas"
DIR_CONTRATOS_EXEMPLOS = RAIZ_REPO / "contratos" / "exemplos"

PASTAS_CONTRATOS = (
    "chamada-agente",
    "retomada-chamado",
    "mensagem-chat",
    "resposta-chat",
    "evento-chamado",
    "pedido-compra",
    "resultado-compra",
    "leitura",
    "consulta-maquina",
    "recusa-consulta",
    "lista-ofertas",
)


def test_paridade_byte_a_byte_schemas_embarcados() -> None:
    esperados = sorted(caminho.name for caminho in DIR_CONTRATOS_SCHEMAS.glob("*.schema.json"))
    embarcados = sorted(caminho.name for caminho in DIR_SCHEMAS.glob("*.schema.json"))
    assert embarcados == esperados
    for nome in esperados:
        assert (DIR_SCHEMAS / nome).read_bytes() == (DIR_CONTRATOS_SCHEMAS / nome).read_bytes()


@pytest.mark.parametrize("pasta", PASTAS_CONTRATOS)
def test_exemplos_validos_passam_na_validacao(pasta: str) -> None:
    arquivos = sorted((DIR_CONTRATOS_EXEMPLOS / pasta).glob("valido-*.json"))
    assert arquivos
    for arquivo in arquivos:
        payload = json.loads(arquivo.read_text(encoding="utf-8"))
        erro = validate_payload_contrato(f"{pasta}.schema.json", payload)
        assert erro is None, f"{arquivo.name} falhou: {erro}"


@pytest.mark.parametrize("pasta", PASTAS_CONTRATOS)
def test_exemplos_invalidos_sao_recusados(pasta: str) -> None:
    arquivos = sorted((DIR_CONTRATOS_EXEMPLOS / pasta).glob("invalido-*.json"))
    for arquivo in arquivos:
        payload = json.loads(arquivo.read_text(encoding="utf-8"))
        erro = validate_payload_contrato(f"{pasta}.schema.json", payload)
        if erro is None:
            assert "regras" in arquivo.name or "empresa" in arquivo.name or "detalhe" in arquivo.name


def test_rejeita_data_impossivel_e_prefixo_divergente() -> None:
    leitura_data_impossivel = {
        "empresaId": "emp-fabrica-01",
        "maquinaId": "maq-m204",
        "medidoEm": "2026-02-30T00:00:00Z",
        "medida": {
            "grandeza": "vibracao_rms_mm_s",
            "valor": 2.1,
            "limiteNormal": 4.5,
        },
        "normal": True,
    }
    erro_data = validate_payload_contrato("leitura.schema.json", leitura_data_impossivel)
    assert erro_data is not None

    evento_prefixo_errado = {
        "eventoId": "cha-9999:manual:1",
        "chamadoId": "cha-0001",
        "empresaId": "emp-fabrica-01",
        "maquinaId": "maq-m204",
        "instante": "2026-12-30T12:00:00.123Z",
        "origem": "agente",
        "etapa": "manual",
        "descricao": "Trecho encontrado.",
        "trechoManual": {
            "documento": "manual-m204.pdf",
            "pagina": 12,
            "texto": "Rolamento 6205.",
        },
    }
    erro_prefixo = validate_payload_contrato("evento-chamado.schema.json", evento_prefixo_errado)
    assert erro_prefixo is not None
    assert "cha-0001:" in erro_prefixo


def test_format_instante_utc_ms() -> None:
    instante = datetime(2026, 12, 30, 12, 34, 56, 789456, tzinfo=UTC)
    assert format_instante_utc_ms(instante) == "2026-12-30T12:34:56.789Z"
    with pytest.raises(ValueError):
        format_instante_utc_ms(datetime(2026, 12, 30, 12, 0, 0))
