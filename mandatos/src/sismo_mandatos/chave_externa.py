from typing import Any, Protocol

from cryptography.hazmat.primitives import serialization
from jwcrypto.jwk import JWK


class Assinador(Protocol):
    def sign(self, dados: bytes) -> bytes: ...


class _ChaveDeAssinatura:
    key_size = 256

    def __init__(self, assinador: Assinador) -> None:
        self._assinador = assinador

    def sign(self, dados: bytes, _algoritmo: Any) -> bytes:
        return self._assinador.sign(dados)


class ChaveExterna(JWK):
    chave_de_assinatura: _ChaveDeAssinatura

    def get_op_key(self, operation: str | None = None, arg: Any = None) -> Any:
        if operation == "sign":
            return self.chave_de_assinatura
        return super().get_op_key(operation, arg)


def load_chave_externa(publica_der: bytes, assinador: Assinador) -> ChaveExterna:
    pem = serialization.load_der_public_key(publica_der).public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    chave = ChaveExterna()
    chave.import_from_pem(pem)
    object.__setattr__(chave, "chave_de_assinatura", _ChaveDeAssinatura(assinador))
    return chave
