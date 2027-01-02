import re
from datetime import UTC, datetime

FORMATO_INSTANTE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z")


def parse_instante(texto: str) -> datetime:
    if not FORMATO_INSTANTE.fullmatch(texto):
        raise ValueError("Instante fora do formato UTC.")
    return datetime.fromisoformat(texto)


def format_instante(instante: datetime) -> str:
    return instante.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def get_vencimento(valida_ate: str) -> int:
    return int(parse_instante(valida_ate).timestamp())


def is_vencida(valida_ate: str, agora: datetime) -> bool:
    return agora.timestamp() >= get_vencimento(valida_ate)
