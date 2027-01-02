import math
import time
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import uuid4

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
from ap2.sdk.mandate import MandateClient
from ap2.sdk.payment_mandate_chain import PaymentMandateChain
from jwcrypto.jwk import JWK

from sismo_mandatos.configure_sdk import configure_sdk
from sismo_mandatos.instante import get_vencimento, parse_instante
from sismo_mandatos.tipos import Autorizacao, Fornecedor, PedidoVerificacao, RegistroAutorizacao

MOEDA = "BRL"
DESTINO = "pagamentos"
INSTRUMENTO = PaymentInstrument(id="carteira-sismo", type="x402")

configure_sdk()


class MandatoInvalido(Exception):
    pass


@dataclass(frozen=True)
class Termos:
    limite_por_compra_centavos: int
    orcamento_total_centavos: int
    fornecedores: tuple[Fornecedor, ...]
    vencimento: int

    def find_fornecedor(self, fornecedor_id: str) -> Fornecedor | None:
        return next((item for item in self.fornecedores if item.fornecedor_id == fornecedor_id), None)


def to_reais_do_sdk(centavos: int) -> float:
    reais = centavos / 100
    return reais if int(reais * 100) == centavos else math.nextafter(reais, math.inf)


def to_centavos(reais: float) -> int:
    return int(reais * 100)


def _get_identidade(autorizacao: Autorizacao) -> dict[str, str]:
    return {
        "autorizacaoId": autorizacao.autorizacao_id,
        "empresaId": autorizacao.empresa_id,
        "maquinaId": autorizacao.maquina_id,
        "usuarioId": autorizacao.usuario_id,
    }


def _find_regra(mandato: Any, tipo: type[Any]) -> Any:
    regras = [regra for regra in mandato.constraints if isinstance(regra, tipo)]
    if len(regras) != 1:
        raise ValueError("Mandato sem uma regra esperada.")
    return regras[0]


def _to_termos(mandato: Any, autorizacao: Autorizacao) -> Termos:
    limite = _find_regra(mandato, AmountRange)
    orcamento = _find_regra(mandato, Budget)
    if limite.currency != MOEDA or orcamento.currency != MOEDA:
        raise ValueError("Mandato em outra moeda.")
    if mandato.risk_data != _get_identidade(autorizacao):
        raise ValueError("Mandato de outra autorização.")
    termos = Termos(
        limite_por_compra_centavos=int(limite.max),
        orcamento_total_centavos=to_centavos(orcamento.max),
        fornecedores=tuple(
            Fornecedor(fornecedorId=item.id, nome=item.name) for item in _find_regra(mandato, AllowedPayees).allowed
        ),
        vencimento=int(mandato.exp),
    )
    if termos != _get_termos_registrados(autorizacao):
        raise ValueError("Mandato diferente da autorização registrada.")
    return termos


def _get_termos_registrados(autorizacao: Autorizacao) -> Termos:
    return Termos(
        limite_por_compra_centavos=autorizacao.limite_por_compra_centavos,
        orcamento_total_centavos=autorizacao.orcamento_total_centavos,
        fornecedores=tuple(autorizacao.fornecedores),
        vencimento=get_vencimento(autorizacao.valida_ate),
    )


class CartorioAp2:
    def __init__(self, chave_usuario: JWK, chave_agente: JWK) -> None:
        self._cliente = MandateClient()
        self._chave_usuario = chave_usuario
        self._chave_agente = chave_agente
        self._publica_usuario = JWK.from_json(chave_usuario.export_public())

    def create_aberto(self, autorizacao: Autorizacao) -> str:
        mandato = OpenPaymentMandate(
            constraints=[
                AmountRange(currency=MOEDA, max=autorizacao.limite_por_compra_centavos),
                Budget(currency=MOEDA, max=to_reais_do_sdk(autorizacao.orcamento_total_centavos)),
                AllowedPayees(
                    allowed=[Merchant(id=item.fornecedor_id, name=item.nome) for item in autorizacao.fornecedores]
                ),
                AgentRecurrence(frequency=Frequency.ON_DEMAND),
            ],
            cnf={"jwk": self._chave_agente.export_public(as_dict=True)},
            risk_data=_get_identidade(autorizacao),
            iat=int(parse_instante(autorizacao.criada_em).timestamp()),
            exp=get_vencimento(autorizacao.valida_ate),
        )
        return str(self._cliente.create([mandato], self._chave_usuario))

    def read_aberto(self, registro: RegistroAutorizacao, agora: datetime) -> Termos:
        try:
            lido = self._cliente.verify(
                registro.mandato,
                self._publica_usuario,
                payload_type=OpenPaymentMandate,
                clock_skew_seconds=0,
                current_time=_get_horario(registro, agora),
            )
            return _to_termos(lido.mandate_payload, registro.autorizacao)
        except Exception as erro:
            raise MandatoInvalido(type(erro).__name__) from None

    def close_compra(
        self, registro: RegistroAutorizacao, pedido: PedidoVerificacao, fornecedor: Fornecedor, agora: datetime
    ) -> str:
        nonce = str(uuid4())
        compra = PaymentMandate(
            transaction_id=pedido.chave_compra,
            payee=Merchant(id=fornecedor.fornecedor_id, name=fornecedor.nome),
            payment_amount=Amount(amount=pedido.valor_centavos, currency=MOEDA),
            payment_instrument=INSTRUMENTO,
        )
        cadeia = str(self._cliente.present(self._chave_agente, registro.mandato, [compra], aud=DESTINO, nonce=nonce))
        self.check_compra(cadeia, registro, pedido, nonce, agora)
        return cadeia

    def check_compra(
        self, cadeia: str, registro: RegistroAutorizacao, pedido: PedidoVerificacao, nonce: str, agora: datetime
    ) -> None:
        try:
            conteudo = self._cliente.verify(
                cadeia,
                lambda _token: self._publica_usuario,
                expected_aud=DESTINO,
                expected_nonce=nonce,
                clock_skew_seconds=0,
                current_time=max(int(time.time()), _get_horario(registro, agora)),
            )
            violacoes = PaymentMandateChain.parse(conteudo).verify(
                expected_transaction_id=pedido.chave_compra,
                mandate_context=MandateContext(total_amount=pedido.gasto_centavos),
            )
        except Exception as erro:
            raise MandatoInvalido(type(erro).__name__) from None
        if violacoes:
            raise MandatoInvalido("CompraForaDoMandato")


def _get_horario(registro: RegistroAutorizacao, agora: datetime) -> int:
    return int(max(agora, parse_instante(registro.autorizacao.criada_em)).timestamp())
