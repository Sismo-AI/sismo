import math
import os
from dataclasses import dataclass
from pathlib import Path

DIR_PACOTE = Path(__file__).resolve().parent
DIR_RAIZ_AGENTE = DIR_PACOTE.parents[1]
CAMINHO_MANUAL_CONTAINER = Path("/app/dados/manual-m204.json")


@dataclass(frozen=True)
class ConfigAgente:
    aws_region: str
    bedrock_model_id: str
    bedrock_knowledge_base_id: str | None
    manual_caminho_local: Path
    rag_confianca_minima: float
    vendedor_url: str
    pagamentos_funcao_comprar: str
    sensor_funcao_ler_medida: str
    historico_tabela: str
    agente_tabela_estado: str
    host: str
    port: int


def _resolve_caminho_manual(valor_env: str | None) -> Path:
    base_padrao = (
        CAMINHO_MANUAL_CONTAINER
        if CAMINHO_MANUAL_CONTAINER.exists()
        else DIR_RAIZ_AGENTE / "dados" / "manual-m204.json"
    )
    if valor_env is None or valor_env.strip() == "":
        return base_padrao.resolve()
    candidato = Path(valor_env.strip())
    if ".." in candidato.parts:
        raise ValueError("MANUAL_CAMINHO_LOCAL não pode conter navegação de diretório ('..').")
    if candidato.is_absolute():
        return candidato.resolve()
    base_dir = Path("/app") if Path("/app/dados").exists() else DIR_RAIZ_AGENTE
    resolvido = (base_dir / candidato).resolve()
    base_resolvida = base_dir.resolve()
    if not resolvido.is_relative_to(base_resolvida):
        raise ValueError("MANUAL_CAMINHO_LOCAL deve permanecer dentro do diretório do aplicativo.")
    return resolvido


def _parse_confianca_minima(valor_env: str | None) -> float:
    if valor_env is None or valor_env.strip() == "":
        return 0.65
    confianca = float(valor_env.strip())
    if not math.isfinite(confianca) or not 0.0 < confianca <= 1.0:
        raise ValueError("RAG_CONFIANCA_MINIMA deve ser um número finito no intervalo (0, 1].")
    return confianca


def _parse_porta(valor_env: str | None) -> int:
    if valor_env is None or valor_env.strip() == "":
        return 8080
    porta = int(valor_env.strip())
    if not 1 <= porta <= 65535:
        raise ValueError("PORT deve estar entre 1 e 65535.")
    return porta


def load_config_agente() -> ConfigAgente:
    kb_id = os.getenv("BEDROCK_KNOWLEDGE_BASE_ID")
    kb_limpo = kb_id.strip() if kb_id is not None and kb_id.strip() != "" else None
    return ConfigAgente(
        aws_region=os.getenv("AWS_REGION", "us-east-1").strip() or "us-east-1",
        bedrock_model_id=os.getenv(
            "BEDROCK_MODEL_ID",
            "us.anthropic.claude-3-5-sonnet-20241022-v2:0",
        ).strip(),
        bedrock_knowledge_base_id=kb_limpo,
        manual_caminho_local=_resolve_caminho_manual(os.getenv("MANUAL_CAMINHO_LOCAL")),
        rag_confianca_minima=_parse_confianca_minima(os.getenv("RAG_CONFIANCA_MINIMA")),
        vendedor_url=os.getenv("VENDEDOR_URL", "http://127.0.0.1:3000").strip(),
        pagamentos_funcao_comprar=os.getenv("PAGAMENTOS_FUNCAO_COMPRAR", "sismo-pagamentos-comprar").strip(),
        sensor_funcao_ler_medida=os.getenv("SENSOR_FUNCAO_LER_MEDIDA", "sismo-sensor-ler-medida").strip(),
        historico_tabela=os.getenv("HISTORICO_TABELA", "sismo-historico").strip(),
        agente_tabela_estado=os.getenv("AGENTE_TABELA_ESTADO", "sismo-agente-estado").strip(),
        host=os.getenv("HOST", "0.0.0.0").strip() or "0.0.0.0",
        port=_parse_porta(os.getenv("PORT")),
    )
