import pytest
from pydantic import ValidationError
from simulados import CONTRATOS, Ambiente, is_do_contrato, read_contrato

from sismo_mandatos.handlers import OperacaoRecusada
from sismo_mandatos.tipos import ConsultaMaquina, Entrada, PedidoAutorizacao, PedidoVerificacao

FORMATOS: dict[str, type[Entrada]] = {
    "pedido-autorizacao": PedidoAutorizacao,
    "consulta-maquina": ConsultaMaquina,
    "pedido-verificacao": PedidoVerificacao,
}
EXEMPLOS = [(nome, item.name) for nome in FORMATOS for item in (CONTRATOS / "exemplos" / nome).glob("*.json")]


def is_aceito(nome: str, dados: object) -> bool:
    try:
        FORMATOS[nome].model_validate(dados)
    except ValidationError:
        return False
    return True


@pytest.mark.parametrize(("nome", "arquivo"), EXEMPLOS)
def test_entrada_segue_os_exemplos_do_contrato(nome: str, arquivo: str) -> None:
    dados = read_contrato(f"exemplos/{nome}/{arquivo}")
    assert is_aceito(nome, dados) is is_do_contrato(nome, dados) is arquivo.startswith("valido-")


@pytest.mark.parametrize(
    "valida_ate",
    [
        "2027-13-01T00:00:00Z",
        "2027-02-30T00:00:00Z",
        "2027-01-31T23:59:59",
        "2027-01-31T23:59:59-03:00",
        "2027-01-31 23:59:59Z",
        "amanhã",
        1801439999,
    ],
)
def test_data_invalida_e_recusada_como_no_contrato(valida_ate: object) -> None:
    dados = {**read_contrato("exemplos/pedido-autorizacao/valido-demonstracao.json"), "validaAte": valida_ate}
    assert not is_do_contrato("pedido-autorizacao", dados)
    assert not is_aceito("pedido-autorizacao", dados)


@pytest.mark.parametrize("valor", [2800.5, -1, 0, "280000", True, None, 100_000_001])
def test_dinheiro_fora_do_formato_e_recusado(valor: object) -> None:
    dados = {**read_contrato("exemplos/pedido-verificacao/valido-peca.json"), "valorCentavos": valor}
    assert not is_aceito("pedido-verificacao", dados)


def test_campo_citado_como_nulo_ou_em_outro_estilo_e_recusado() -> None:
    dados = read_contrato("exemplos/pedido-verificacao/valido-peca.json")
    for extra in ({"aprovacaoId": None}, {"aprovacaoGasta": None}, {"aprovacao_id": "apr-1"}):
        assert not is_do_contrato("pedido-verificacao", {**dados, **extra})
        assert not is_aceito("pedido-verificacao", {**dados, **extra})


def test_saidas_seguem_o_contrato(ambiente: Ambiente) -> None:
    assert is_do_contrato("autorizacao-da-maquina", ambiente.read_autorizacao())
    assert is_do_contrato("decisao-verificacao", ambiente.verify_compra())
    assert is_do_contrato("autorizacao", ambiente.create_autorizacao())
    assert is_do_contrato("autorizacao-da-maquina", ambiente.read_autorizacao())
    assert is_do_contrato("decisao-verificacao", ambiente.verify_compra())
    assert is_do_contrato("decisao-verificacao", ambiente.verify_compra(valorCentavos=900_000))
    assert is_do_contrato("decisao-verificacao", ambiente.verify_compra(fornecedorId="forn-outro"))


def test_aprovacao_guardada_segue_o_contrato(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    ambiente.verify_compra(valorCentavos=900_000)
    registro = ambiente.repositorio.get_ultima_autorizacao("emp-alimentos-ficticia", "maq-m204")
    assert registro
    pendente = ambiente.repositorio.find_aprovacao_pendente(registro, "cha-0001:peca", ambiente.agora)
    assert pendente
    assert is_do_contrato("aprovacao", pendente.aprovacao.model_dump(by_alias=True))


@pytest.mark.parametrize("pedido", [None, [], "texto", {}, {"empresaId": "emp-segredo"}])
def test_pedido_fora_do_formato_termina_com_erro_sem_mostrar_o_conteudo(ambiente: Ambiente, pedido: object) -> None:
    for handler in (ambiente._criar, ambiente._ver, ambiente._verificar):
        with pytest.raises(OperacaoRecusada, match="^pedido_invalido$") as erro:
            handler(pedido, None)
        assert erro.value.__suppress_context__
    assert {item["motivo"] for item in ambiente.registros} == {"pedido_invalido"}
    assert "emp-segredo" not in str(ambiente.registros)
