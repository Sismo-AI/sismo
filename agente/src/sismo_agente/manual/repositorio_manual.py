import math
import re
from typing import Protocol

from sismo_agente.tipos import ResultadoConsultaManual

PADRAO_CARACTERES_CONTROLE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]")


class RepositorioManual(Protocol):
    def search_manual(
        self,
        maquina_id: str,
        consulta: str,
        confianca_minima: float = 0.65,
    ) -> ResultadoConsultaManual: ...


def sanitize_texto_dado(texto: str) -> str:
    normalizado = texto.replace("\r\n", "\n").replace("\r", "\n")
    limpo = PADRAO_CARACTERES_CONTROLE.sub("", normalizado)
    return limpo.strip()


def validate_confianca_minima(valor: float) -> bool:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        return False
    return math.isfinite(valor) and 0.0 < float(valor) <= 1.0
