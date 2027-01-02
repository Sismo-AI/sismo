import base64
import random
import re
from dataclasses import replace
from pathlib import Path

import pytest
from ap2.sdk import checkout_mandate_chain, mandate, payment_mandate_chain
from simulados import Ambiente, AssinadorSimulado, create_chave, read_contrato

from sismo_mandatos.mandato_ap2 import CartorioAp2, MandatoInvalido, to_centavos, to_reais_do_sdk
from sismo_mandatos.tipos import PedidoVerificacao, RegistroAutorizacao


@pytest.fixture
def registro(ambiente: Ambiente) -> RegistroAutorizacao:
    ambiente.create_autorizacao()
    guardado = ambiente.repositorio.get_ultima_autorizacao("emp-alimentos-ficticia", "maq-m204")
    assert guardado
    return guardado


@pytest.fixture
def pedido() -> PedidoVerificacao:
    return PedidoVerificacao.model_validate(read_contrato("exemplos/pedido-verificacao/valido-primeira-compra.json"))


def change_mandato(cadeia: str, campo: bytes, valor: bytes) -> str:
    partes = cadeia.split("~")
    for posicao in reversed(range(len(partes))):
        pedacos = partes[posicao].split(".")
        alvo = 1 if len(pedacos) == 3 else 0
        dados = base64.urlsafe_b64decode(pedacos[alvo] + "=" * (-len(pedacos[alvo]) % 4))
        alterado = re.sub(campo, valor, dados, count=1)
        if alterado != dados:
            pedacos[alvo] = base64.urlsafe_b64encode(alterado).rstrip(b"=").decode()
            partes[posicao] = ".".join(pedacos)
            return "~".join(partes)
    raise LookupError("campo do mandato não encontrado")


def close_compra(
    ambiente: Ambiente, registro: RegistroAutorizacao, pedido: PedidoVerificacao, monkeypatch: pytest.MonkeyPatch
) -> tuple[str, str]:
    monkeypatch.setattr("sismo_mandatos.mandato_ap2.uuid4", lambda: "nonce-fixo")
    fornecedor = registro.autorizacao.fornecedores[0]
    return ambiente.cartorio.close_compra(registro, pedido, fornecedor, ambiente.agora), "nonce-fixo"


def test_assina_e_verifica_com_chave_fora_do_processo(
    ambiente: Ambiente, registro: RegistroAutorizacao, pedido: PedidoVerificacao, monkeypatch: pytest.MonkeyPatch
) -> None:
    termos = ambiente.cartorio.read_aberto(registro, ambiente.agora)
    assert (termos.limite_por_compra_centavos, termos.orcamento_total_centavos) == (500_000, 800_000)
    assert list(termos.fornecedores) == registro.autorizacao.fornecedores
    cadeia, nonce = close_compra(ambiente, registro, pedido, monkeypatch)
    ambiente.cartorio.check_compra(cadeia, registro, pedido, nonce, ambiente.agora)
    assert (ambiente.usuario.total, ambiente.agente.total) == (1, 1)


@pytest.mark.parametrize(
    ("campo", "valor"),
    [
        (rb'"max": ?500000', b'"max": 900000'),
        (rb'"max": ?8000', b'"max": 9000'),
        (rb"forn-rolamentos", b"forn-intrusos"),
        (rb'"exp": ?\d+', b'"exp": 9999999999'),
        (rb"emp-alimentos-ficticia", b"emp-outra"),
    ],
)
def test_autorizacao_alterada_e_recusada(
    ambiente: Ambiente, registro: RegistroAutorizacao, campo: bytes, valor: bytes
) -> None:
    alterado = replace(registro, mandato=change_mandato(registro.mandato, campo, valor))
    with pytest.raises(MandatoInvalido):
        ambiente.cartorio.read_aberto(alterado, ambiente.agora)


@pytest.mark.parametrize(
    "campos",
    [
        {"limite_por_compra_centavos": 900_000},
        {"orcamento_total_centavos": 900_000},
        {"valida_ate": "2099-01-01T00:00:00Z"},
        {"fornecedores": []},
        {"empresa_id": "emp-outra"},
    ],
)
def test_registro_diferente_do_mandato_e_recusado(
    ambiente: Ambiente, registro: RegistroAutorizacao, campos: dict[str, object]
) -> None:
    alterado = replace(registro, autorizacao=registro.autorizacao.model_copy(update=campos))
    with pytest.raises(MandatoInvalido):
        ambiente.cartorio.read_aberto(alterado, ambiente.agora)


@pytest.mark.parametrize(
    ("campo", "valor", "erro"),
    [
        (rb'"amount": ?280000', b'"amount": 100000', "ValidationError"),
        (rb'"iat": ?\d+', b'"iat": 1', "InvalidJWSSignature"),
    ],
)
def test_compra_alterada_e_recusada_no_parse_e_no_verify(
    ambiente: Ambiente,
    registro: RegistroAutorizacao,
    pedido: PedidoVerificacao,
    monkeypatch: pytest.MonkeyPatch,
    campo: bytes,
    valor: bytes,
    erro: str,
) -> None:
    cadeia, nonce = close_compra(ambiente, registro, pedido, monkeypatch)
    with pytest.raises(MandatoInvalido, match=f"^{erro}$"):
        ambiente.cartorio.check_compra(change_mandato(cadeia, campo, valor), registro, pedido, nonce, ambiente.agora)


@pytest.mark.parametrize(
    ("campos", "nonce"),
    [({"chave_compra": "cha-0002:peca"}, "nonce-fixo"), ({"gasto_centavos": 800_000}, "nonce-fixo"), ({}, "outro")],
)
def test_mandato_fechado_so_vale_para_a_propria_compra(
    ambiente: Ambiente,
    registro: RegistroAutorizacao,
    pedido: PedidoVerificacao,
    monkeypatch: pytest.MonkeyPatch,
    campos: dict[str, object],
    nonce: str,
) -> None:
    cadeia, _ = close_compra(ambiente, registro, pedido, monkeypatch)
    with pytest.raises(MandatoInvalido):
        ambiente.cartorio.check_compra(cadeia, registro, pedido.model_copy(update=campos), nonce, ambiente.agora)


def test_assinatura_de_outra_chave_e_recusada(
    ambiente: Ambiente, registro: RegistroAutorizacao, pedido: PedidoVerificacao
) -> None:
    usuario, agente = create_chave(AssinadorSimulado()), create_chave(AssinadorSimulado())
    with pytest.raises(MandatoInvalido, match="^InvalidJWSSignature$"):
        CartorioAp2(usuario, agente).read_aberto(registro, ambiente.agora)
    estranho = CartorioAp2(ambiente.cartorio._chave_usuario, agente)
    with pytest.raises(MandatoInvalido, match="^InvalidJWSSignature$"):
        estranho.close_compra(registro, pedido, registro.autorizacao.fornecedores[0], ambiente.agora)


def test_centavos_sobrevivem_ao_formato_do_sdk() -> None:
    sorteio = random.Random(112)
    valores = [*range(1, 200_001), *(sorteio.randint(1, 100_000_000) for _ in range(200_000)), 100_000_000]
    assert all(to_centavos(to_reais_do_sdk(valor)) == valor for valor in valores)


def test_log_do_sdk_fica_desligado_nos_tres_modulos(
    ambiente: Ambiente, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    caminho = tmp_path / "mandatos.log"
    monkeypatch.setattr(mandate, "LOG_FILE_PATH", str(caminho))
    for modulo in (mandate, payment_mandate_chain, checkout_mandate_chain):
        modulo._log_event("teste", "antes", {"mandato": "segredo"})
    ambiente.create_autorizacao()
    assert ambiente.verify_compra()["decisao"] == "autorizada"
    assert not caminho.exists()
