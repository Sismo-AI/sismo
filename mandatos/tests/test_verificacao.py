from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import timedelta
from threading import Barrier
from typing import Any

import pytest
from simulados import Ambiente

from sismo_mandatos.handlers import OperacaoRecusada


def test_compra_dentro_do_limite_e_autorizada(ambiente: Ambiente) -> None:
    ativa = ambiente.create_autorizacao()
    decisao = ambiente.verify_compra()
    assert decisao.pop("mandatoFechado")
    assert decisao == {
        "decisao": "autorizada",
        "motivo": "dentro_do_limite",
        "autorizacaoId": ativa["autorizacaoId"],
        "orcamentoTotalCentavos": 800_000,
    }
    assert (ambiente.usuario.total, ambiente.agente.total) == (1, 1)


@pytest.mark.parametrize(
    ("valor", "gasto", "esperado"),
    [
        (499_999, 0, "dentro_do_limite"),
        (500_000, 0, "dentro_do_limite"),
        (500_001, 0, "acima_do_limite_por_compra"),
        (300_000, 499_999, "dentro_do_limite"),
        (300_000, 500_000, "dentro_do_limite"),
        (300_000, 500_001, "orcamento_excedido"),
        (1, 800_000, "orcamento_excedido"),
        (500_001, 800_000, "acima_do_limite_por_compra"),
    ],
)
def test_limite_e_orcamento_valem_ate_o_ultimo_centavo(
    ambiente: Ambiente, valor: int, gasto: int, esperado: str
) -> None:
    ambiente.create_autorizacao()
    assert ambiente.verify_compra(valorCentavos=valor, gastoCentavos=gasto)["motivo"] == esperado


@pytest.mark.parametrize("orcamento", [29, 57, 113, 999_997])
def test_orcamento_que_o_sdk_arredonda_errado_aceita_a_compra_exata(ambiente: Ambiente, orcamento: int) -> None:
    ambiente.create_autorizacao(limitePorCompraCentavos=orcamento, orcamentoTotalCentavos=orcamento)
    decisao = ambiente.verify_compra(valorCentavos=orcamento)
    assert (decisao["decisao"], decisao["orcamentoTotalCentavos"]) == ("autorizada", orcamento)
    assert ambiente.verify_compra(valorCentavos=orcamento, gastoCentavos=1)["motivo"] == "orcamento_excedido"


def test_sem_autorizacao_e_negada(ambiente: Ambiente) -> None:
    assert ambiente.verify_compra() == {"decisao": "negada", "motivo": "autorizacao_inexistente"}


def test_autorizacao_de_outra_empresa_ou_maquina_nao_serve(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    for campos in ({"empresaId": "emp-outra"}, {"maquinaId": "maq-outra"}):
        assert ambiente.verify_compra(**campos) == {"decisao": "negada", "motivo": "autorizacao_inexistente"}


def test_fornecedor_de_fora_e_negado_sem_pedir_aprovacao(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    decisao = ambiente.verify_compra(fornecedorId="forn-outro", valorCentavos=900_000)
    assert (decisao["decisao"], decisao["motivo"]) == ("negada", "fornecedor_nao_autorizado")


def test_autorizacao_revogada_e_negada(ambiente: Ambiente) -> None:
    ativa = ambiente.create_autorizacao()
    chave = ("emp-alimentos-ficticia", "maq-m204")
    registro = ambiente.repositorio._autorizacoes[chave][-1]
    revogada = registro.autorizacao.model_copy(update={"estado": "revogada", "revogada_em": ambiente.get_instante()})
    ambiente.repositorio._autorizacoes[chave] = [replace(registro, autorizacao=revogada)]
    assert ambiente.verify_compra() == {
        "decisao": "negada",
        "motivo": "autorizacao_revogada",
        "autorizacaoId": ativa["autorizacaoId"],
    }
    assert ambiente.read_autorizacao() == {"autorizacao": None}


@pytest.mark.parametrize(
    ("segundos", "esperado"),
    [(3599, "dentro_do_limite"), (3600, "autorizacao_expirada"), (3601, "autorizacao_expirada")],
)
def test_validade_nao_tem_folga(ambiente: Ambiente, segundos: int, esperado: str) -> None:
    ambiente.create_autorizacao(validaAte=ambiente.get_instante(seconds=3600))
    ambiente.agora += timedelta(seconds=segundos)
    assert ambiente.verify_compra()["motivo"] == esperado


@pytest.mark.parametrize("segundos", [3600, 3605])
def test_validade_que_vence_durante_a_assinatura_e_negada(
    ambiente: Ambiente, monkeypatch: pytest.MonkeyPatch, segundos: int
) -> None:
    monkeypatch.setattr("time.time", lambda: ambiente.agora.timestamp())
    ambiente.create_autorizacao(validaAte=ambiente.get_instante(seconds=3600))
    assinar = ambiente.agente.sign

    def sign_devagar(dados: bytes) -> bytes:
        ambiente.agora += timedelta(seconds=segundos)
        return assinar(dados)

    monkeypatch.setattr(ambiente.agente, "sign", sign_devagar)
    decisao = ambiente.verify_compra()
    assert (decisao["decisao"], decisao["motivo"]) == ("negada", "autorizacao_expirada")


def test_troca_durante_a_assinatura_e_negada(ambiente: Ambiente, monkeypatch: pytest.MonkeyPatch) -> None:
    antiga = ambiente.create_autorizacao()
    assinar = ambiente.agente.sign

    def sign_e_replace(dados: bytes) -> bytes:
        ambiente.create_autorizacao(limitePorCompraCentavos=1)
        return assinar(dados)

    monkeypatch.setattr(ambiente.agente, "sign", sign_e_replace)
    assert ambiente.verify_compra() == {
        "decisao": "negada",
        "motivo": "autorizacao_revogada",
        "autorizacaoId": antiga["autorizacaoId"],
    }


def test_assinatura_errada_dentro_do_prazo_termina_com_erro(
    ambiente: Ambiente, monkeypatch: pytest.MonkeyPatch
) -> None:
    ambiente.create_autorizacao()
    monkeypatch.setattr(ambiente.agente, "sign", ambiente.usuario.sign)
    with pytest.raises(OperacaoRecusada, match="^mandato_invalido$"):
        ambiente.verify_compra()


def test_relogio_atrasado_nao_derruba_autorizacao_recem_criada(ambiente: Ambiente) -> None:
    ambiente.agora += timedelta(seconds=5)
    ambiente.create_autorizacao()
    ambiente.agora -= timedelta(seconds=5)
    assert ambiente.verify_compra()["decisao"] == "autorizada"


def test_repetir_o_pedido_devolve_a_mesma_aprovacao(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    primeira = ambiente.verify_compra(valorCentavos=900_000)
    assert primeira["expiraEm"] == ambiente.get_instante(minutes=30)
    ambiente.agora += timedelta(minutes=29, seconds=59)
    assert ambiente.verify_compra(valorCentavos=900_000) == primeira
    assert ambiente.verify_compra(valorCentavos=100_000, ofertaId="ofe-outra") == primeira
    ambiente.agora += timedelta(seconds=1)
    assert ambiente.verify_compra(valorCentavos=900_000)["aprovacaoId"] != primeira["aprovacaoId"]


def test_aprovacao_pendente_so_vale_para_a_propria_compra(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    ambiente.create_autorizacao(empresaId="emp-outra")
    primeira = ambiente.verify_compra(valorCentavos=900_000)
    assert ambiente.verify_compra(chaveCompra="cha-0001:tecnico")["decisao"] == "autorizada"
    outra = ambiente.verify_compra(empresaId="emp-outra", valorCentavos=900_000)
    assert outra["aprovacaoId"] != primeira["aprovacaoId"]


def test_pendente_da_autorizacao_antiga_nao_prende_a_nova(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    ambiente.verify_compra(valorCentavos=600_000)
    ambiente.create_autorizacao(limitePorCompraCentavos=700_000)
    assert ambiente.verify_compra(valorCentavos=600_000)["decisao"] == "autorizada"


def test_pedidos_simultaneos_criam_uma_so_aprovacao(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    largada = Barrier(8)

    def verify(_: int) -> str:
        largada.wait()
        return str(ambiente.verify_compra(valorCentavos=900_000)["aprovacaoId"])

    with ThreadPoolExecutor(8) as executor:
        assert len(set(executor.map(verify, range(8)))) == 1


def test_troca_durante_a_verificacao_nao_cria_aprovacao_antiga(
    ambiente: Ambiente, monkeypatch: pytest.MonkeyPatch
) -> None:
    antiga = ambiente.create_autorizacao()
    ler = ambiente.cartorio.read_aberto

    def read_e_replace(*argumentos: Any) -> object:
        termos = ler(*argumentos)
        ambiente.create_autorizacao()
        return termos

    monkeypatch.setattr(ambiente.cartorio, "read_aberto", read_e_replace)
    decisao = ambiente.verify_compra(valorCentavos=900_000)
    assert (decisao["motivo"], decisao["autorizacaoId"]) == ("autorizacao_revogada", antiga["autorizacaoId"])


@pytest.mark.parametrize("campo", ["aprovacaoId", "aprovacaoGasta"])
def test_aprovacao_citada_ainda_nao_libera_compra(ambiente: Ambiente, campo: str) -> None:
    ambiente.create_autorizacao()
    assert ambiente.verify_compra(**{campo: "apr-0001"})["motivo"] == "aprovacao_invalida"


def test_decisao_fica_registrada_com_motivo_autorizacao_valor_e_estado(ambiente: Ambiente) -> None:
    ativa = ambiente.create_autorizacao()
    ambiente.verify_compra(valorCentavos=900_000)
    assert ambiente.registros[-1] == {
        "evento": "compra_verificada",
        "chaveCompra": "cha-0001:peca",
        "decisao": "precisa_aprovacao",
        "motivo": "acima_do_limite_por_compra",
        "autorizacaoId": ativa["autorizacaoId"],
        "valorCentavos": "900000",
    }


def test_mandato_trocado_no_banco_termina_com_erro(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    ambiente.create_autorizacao(empresaId="emp-outra", limitePorCompraCentavos=800_000)
    autorizacoes = ambiente.repositorio._autorizacoes
    chave = ("emp-alimentos-ficticia", "maq-m204")
    alheio = autorizacoes[("emp-outra", "maq-m204")][-1].mandato
    autorizacoes[chave] = [replace(autorizacoes[chave][-1], mandato=alheio)]
    with pytest.raises(OperacaoRecusada, match="^mandato_invalido$"):
        ambiente.verify_compra()
