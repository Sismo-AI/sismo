import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

from sismo_mandatos.chave_externa import ChaveExterna, load_chave_externa
from sismo_mandatos.handlers import (
    Dependencias,
    create_handler_criar_autorizacao,
    create_handler_ver_autorizacao,
    create_handler_verificar_compra,
)
from sismo_mandatos.instante import format_instante
from sismo_mandatos.mandato_ap2 import CartorioAp2
from sismo_mandatos.repositorio_memoria import RepositorioMemoria

CONTRATOS = Path(__file__).resolve().parents[2] / "contratos"


class AssinadorSimulado:
    def __init__(self) -> None:
        self._privada = ec.generate_private_key(ec.SECP256R1())
        self.total = 0

    def get_publica(self) -> bytes:
        return self._privada.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )

    def sign(self, dados: bytes) -> bytes:
        self.total += 1
        return self._privada.sign(dados, ec.ECDSA(hashes.SHA256()))


def create_chave(assinador: AssinadorSimulado) -> ChaveExterna:
    return load_chave_externa(assinador.get_publica(), assinador)


class Ambiente:
    def __init__(self) -> None:
        self.agora = datetime.now(UTC).replace(microsecond=0)
        self.usuario = AssinadorSimulado()
        self.agente = AssinadorSimulado()
        self.cartorio = CartorioAp2(create_chave(self.usuario), create_chave(self.agente))
        self.repositorio = RepositorioMemoria()
        self.registros: list[dict[str, str]] = []
        dependencias = Dependencias(self.cartorio, self.repositorio, lambda: self.agora, self.registros.append)
        self._criar = create_handler_criar_autorizacao(dependencias)
        self._ver = create_handler_ver_autorizacao(dependencias)
        self._verificar = create_handler_verificar_compra(dependencias)

    def get_instante(self, **distancia: float) -> str:
        return format_instante(self.agora + timedelta(**distancia))

    def create_pedido(self, **campos: Any) -> dict[str, Any]:
        exemplo = read_contrato("exemplos/pedido-autorizacao/valido-demonstracao.json")
        return {**exemplo, "validaAte": self.get_instante(days=30), **campos}

    def create_autorizacao(self, **campos: Any) -> dict[str, Any]:
        return self._criar(self.create_pedido(**campos), None)

    def read_autorizacao(self, **campos: Any) -> dict[str, Any]:
        return self._ver({"empresaId": "emp-alimentos-ficticia", "maquinaId": "maq-m204", **campos}, None)

    def verify_compra(self, **campos: Any) -> dict[str, Any]:
        exemplo = read_contrato("exemplos/pedido-verificacao/valido-primeira-compra.json")
        return self._verificar({**exemplo, **campos}, None)


def read_contrato(caminho: str) -> dict[str, Any]:
    conteudo: dict[str, Any] = json.loads((CONTRATOS / caminho).read_text(encoding="utf-8"))
    return conteudo


def _create_registro() -> Registry[Any]:
    esquemas = [read_contrato(f"schemas/{item.name}") for item in (CONTRATOS / "schemas").glob("*.json")]
    return Registry().with_resources([(item["$id"], Resource.from_contents(item)) for item in esquemas])


REGISTRO = _create_registro()


def is_do_contrato(nome: str, dados: Any) -> bool:
    esquema = read_contrato(f"schemas/{nome}.schema.json")
    return Draft202012Validator(esquema, registry=REGISTRO, format_checker=FormatChecker()).is_valid(dados)
