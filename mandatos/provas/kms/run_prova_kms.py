# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = [
#   "ap2",
#   "boto3==1.45.11",
#   "botocore[crt]==1.45.11",
#   "jwcrypto==1.5.6",
#   "cryptography==46.0.5",
# ]
#
# [tool.uv.sources]
# ap2 = { git = "https://github.com/google-agentic-commerce/AP2", rev = "v0.2.0" }
# ///
import argparse
import base64
import hashlib
import re
import sys
import time
from pathlib import Path
from typing import Any

import boto3
from ap2.sdk import checkout_mandate_chain, mandate, payment_mandate_chain
from ap2.sdk.constraints import MandateContext
from ap2.sdk.generated.open_payment_mandate import (
    AgentRecurrence,
    AllowedPayees,
    AmountRange,
    Budget,
    Frequency,
    OpenPaymentMandate,
)
from ap2.sdk.generated.payment_mandate import PaymentMandate
from ap2.sdk.generated.types.amount import Amount
from ap2.sdk.generated.types.merchant import Merchant
from ap2.sdk.generated.types.payment_instrument import PaymentInstrument
from ap2.sdk.payment_mandate_chain import PaymentMandateChain
from ap2.sdk.sdjwt import common
from botocore.exceptions import BotoCoreError, ClientError
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from jwcrypto.jwk import JWK
from jwcrypto.jws import InvalidJWSSignature

ETIQUETA_PROVA = "sismo-prova-kms"
DIAS_ATE_EXCLUSAO = 7
FORNECEDOR = Merchant(id="forn-rolamentos", name="Rolamentos Fictícia")


class KmsSimulado:
    def __init__(self) -> None:
        self._chaves: dict[str, ec.EllipticCurvePrivateKey] = {}

    def create_key(self, **_: Any) -> dict[str, Any]:
        chave_id = f"simulada-{len(self._chaves) + 1:04d}"
        self._chaves[chave_id] = ec.generate_private_key(ec.SECP256R1())
        return {"KeyMetadata": {"KeyId": chave_id}}

    def get_public_key(self, KeyId: str) -> dict[str, Any]:
        publica = self._chaves[KeyId].public_key()
        return {
            "PublicKey": publica.public_bytes(
                serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
            )
        }

    def sign(self, KeyId: str, Message: bytes, **_: Any) -> dict[str, Any]:
        algoritmo = ec.ECDSA(utils.Prehashed(hashes.SHA256()))
        return {"Signature": self._chaves[KeyId].sign(Message, algoritmo)}

    def schedule_key_deletion(self, **_: Any) -> dict[str, Any]:
        return {}


class AssinadorKms:
    key_size = 256

    def __init__(self, kms: Any, chave_id: str) -> None:
        self._kms = kms
        self._chave_id = chave_id
        self.total_assinaturas = 0

    def sign(self, dados: bytes, _algoritmo: Any) -> bytes:
        resposta = self._kms.sign(
            KeyId=self._chave_id,
            Message=hashlib.sha256(dados).digest(),
            MessageType="DIGEST",
            SigningAlgorithm="ECDSA_SHA_256",
        )
        self.total_assinaturas += 1
        return bytes(resposta["Signature"])


class JwkKms(JWK):
    def get_op_key(self, operation: str | None = None, arg: Any = None) -> Any:
        if operation == "sign":
            return self.assinador
        return super().get_op_key(operation, arg)


def load_chave(kms: Any, chave_id: str) -> JwkKms:
    der = kms.get_public_key(KeyId=chave_id)["PublicKey"]
    pem = serialization.load_der_public_key(der).public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    chave = JwkKms()
    chave.import_from_pem(pem)
    object.__setattr__(chave, "assinador", AssinadorKms(kms, chave_id))
    return chave


def create_chave(kms: Any, descricao: str) -> str:
    resposta = kms.create_key(
        KeySpec="ECC_NIST_P256",
        KeyUsage="SIGN_VERIFY",
        Description=descricao,
        Tags=[{"TagKey": "projeto", "TagValue": ETIQUETA_PROVA}],
    )
    return str(resposta["KeyMetadata"]["KeyId"])


def configure_sdk() -> None:
    for modulo in (mandate, payment_mandate_chain, checkout_mandate_chain):
        modulo._log_event = lambda *args, **kwargs: None
    common.delegate_claims_from_model = lambda modelo: modelo.model_dump(
        mode="json", by_alias=True, exclude_none=True
    )


def change_mandato(cadeia: str, campo: bytes, valor: bytes) -> str:
    partes = cadeia.split("~")
    for posicao in reversed(range(len(partes))):
        pedacos = partes[posicao].split(".")
        alvo = 1 if len(pedacos) == 3 else 0
        texto = pedacos[alvo]
        dados = base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))
        achado = re.search(campo, dados)
        if achado:
            alterado = dados[: achado.start()] + valor + dados[achado.end() :]
            pedacos[alvo] = base64.urlsafe_b64encode(alterado).rstrip(b"=").decode()
            partes[posicao] = ".".join(pedacos)
            return "~".join(partes)
    raise LookupError("campo do mandato não encontrado")


def read_tamanho_log() -> int:
    caminho = Path(mandate.LOG_FILE_PATH)
    return caminho.stat().st_size if caminho.exists() else 0


def check_mandatos(usuario: JwkKms, agente: JwkKms) -> list[tuple[str, bool]]:
    cliente = mandate.MandateClient()
    agora = int(time.time())
    aberto = cliente.create(
        [
            OpenPaymentMandate(
                constraints=[
                    AmountRange(currency="BRL", max=500_000),
                    AllowedPayees(allowed=[FORNECEDOR]),
                    Budget(currency="BRL", max=8000),
                    AgentRecurrence(frequency=Frequency.ON_DEMAND),
                ],
                cnf={"jwk": agente.export_public(as_dict=True)},
                iat=agora,
                exp=agora + 3600,
            )
        ],
        usuario,
    )

    def create_fechado(centavos: int, chave: JWK, fornecedor: Merchant = FORNECEDOR) -> str:
        compra = PaymentMandate(
            transaction_id="compra-prova",
            payee=fornecedor,
            payment_amount=Amount(amount=centavos, currency="BRL"),
            payment_instrument=PaymentInstrument(id="carteira-prova", type="x402"),
        )
        return str(cliente.present(chave, aberto, [compra], aud="pagamentos", nonce="n1"))

    def check_compra(cadeia: str, raiz: JWK, gasto: int = 0) -> str:
        publica = JWK.from_json(raiz.export_public())
        try:
            conteudo = cliente.verify(
                cadeia, lambda _: publica, expected_aud="pagamentos", expected_nonce="n1"
            )
        except InvalidJWSSignature:
            return "assinatura_recusada"
        contexto = MandateContext(total_amount=gasto, total_uses=0)
        violacoes = PaymentMandateChain.parse(conteudo).verify(mandate_context=contexto)
        return "regra_recusada" if violacoes else "aceita"

    def is_alteracao_recusada(campo: bytes, valor: bytes) -> bool:
        try:
            return check_compra(change_mandato(dentro, campo, valor), usuario) != "aceita"
        except ValueError:
            return True

    estranha = JWK.generate(kty="EC", crv="P-256")
    outro = Merchant(id="forn-estranho", name="Outro")
    dentro = create_fechado(400_000, agente)
    return [
        ("Compra dentro da autorização é aceita", check_compra(dentro, usuario) == "aceita"),
        (
            "Compra acima do limite é recusada",
            check_compra(create_fechado(600_000, agente), usuario) == "regra_recusada",
        ),
        (
            "Compra que estoura o orçamento é recusada",
            check_compra(create_fechado(400_000, agente), usuario, 700_000) == "regra_recusada",
        ),
        (
            "Fornecedor fora da lista é recusado",
            check_compra(create_fechado(1_000, agente, outro), usuario) == "regra_recusada",
        ),
        (
            "Mandato fechado por outra chave é recusado",
            check_compra(create_fechado(1_000, estranha), usuario) == "assinatura_recusada",
        ),
        (
            "Autorização conferida com a chave errada é recusada",
            check_compra(dentro, agente) == "assinatura_recusada",
        ),
        (
            "Valor da compra alterado depois de assinado é recusado",
            is_alteracao_recusada(rb'"amount": ?400000', b'"amount": 100000'),
        ),
        (
            "Limite da autorização alterado depois de assinado é recusado",
            is_alteracao_recusada(rb'"max": ?500000', b'"max": 900000'),
        ),
        (
            "Conteúdo assinado alterado é recusado",
            is_alteracao_recusada(rb'"iat": ?\d+', b'"iat": 1'),
        ),
    ]


def run_prova(kms: Any) -> int:
    configure_sdk()
    log_antes = read_tamanho_log()
    chaves: list[str] = []
    resultados: list[tuple[str, bool]] = []
    try:
        chaves.append(create_chave(kms, "Prova #30: chave do usuario"))
        chaves.append(create_chave(kms, "Prova #30: chave que fecha a compra"))
        print("Duas chaves ECC_NIST_P256 criadas.")
        usuario = load_chave(kms, chaves[0])
        agente = load_chave(kms, chaves[1])
        resultados = check_mandatos(usuario, agente)
        total = usuario.assinador.total_assinaturas + agente.assinador.total_assinaturas
        usou_as_duas = all(chave.assinador.total_assinaturas > 0 for chave in (usuario, agente))
        resultados.append(("As assinaturas passaram pelas duas chaves", usou_as_duas))
        resultados.append(("O SDK não gravou o mandato em log", read_tamanho_log() == log_antes))
        print(f"Chamadas de Sign no KMS: {total}")
    except (BotoCoreError, ClientError) as erro:
        print(f"Erro da AWS: {erro}")
    finally:
        falhas_exclusao = delete_chaves(kms, chaves)

    for descricao, passou in resultados:
        print(f"{'OK    ' if passou else 'FALHOU'} | {descricao}")
    aprovada = bool(resultados) and all(passou for _, passou in resultados)
    print("RESULTADO: PASSOU" if aprovada else "RESULTADO: NÃO PASSOU")
    return 0 if aprovada and falhas_exclusao == 0 else 1


def delete_chaves(kms: Any, chaves: list[str]) -> int:
    falhas = 0
    for chave_id in chaves:
        try:
            kms.schedule_key_deletion(KeyId=chave_id, PendingWindowInDays=DIAS_ATE_EXCLUSAO)
            print(f"Exclusão agendada para a chave final {chave_id[-4:]}.")
        except (BotoCoreError, ClientError) as erro:
            falhas += 1
            print(f"ATENÇÃO: apague a chave {chave_id} no console do KMS. Erro: {erro}")
    return falhas


def main() -> int:
    parser = argparse.ArgumentParser()
    modo = parser.add_mutually_exclusive_group(required=True)
    modo.add_argument("--simulado", action="store_true")
    modo.add_argument("--perfil")
    parser.add_argument("--regiao", default="us-east-1")
    args = parser.parse_args()

    if args.simulado:
        print("Modo simulado: nada é criado na AWS.")
        return run_prova(KmsSimulado())
    try:
        kms = boto3.Session(profile_name=args.perfil, region_name=args.regiao).client("kms")
    except (BotoCoreError, ClientError) as erro:
        print(f"Não foi possível abrir o perfil da AWS: {erro}")
        return 1
    return run_prova(kms)


if __name__ == "__main__":
    sys.exit(main())
