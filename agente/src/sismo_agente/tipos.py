from dataclasses import dataclass
from datetime import UTC, datetime


@dataclass(frozen=True)
class ReferenciaTrechoManual:
    documento: str
    pagina: int


@dataclass(frozen=True)
class TrechoManualRecuperado:
    documento: str
    pagina: int
    titulo_secao: str
    texto: str
    confianca: float
    codigos_peca_citados: tuple[str, ...]


@dataclass(frozen=True)
class ResultadoConsultaManual:
    encontrado: bool
    confiavel: bool
    trecho: TrechoManualRecuperado | None
    motivo_incerteza: str | None


@dataclass(frozen=True)
class PaginaManual:
    documento: str
    maquina_id: str
    pagina: int
    titulo_secao: str
    texto: str
    palavras_chave: tuple[str, ...]
    codigos_peca_citados: tuple[str, ...]


def format_instante_utc(valor: datetime) -> str:
    if valor.tzinfo is None or valor.utcoffset() is None:
        raise ValueError("Instante deve incluir fuso horário.")
    return valor.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
