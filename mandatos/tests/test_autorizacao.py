from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from simulados import Ambiente

from sismo_mandatos.handlers import OperacaoRecusada


def test_cria_e_mostra_a_autorizacao_ativa(ambiente: Ambiente) -> None:
    criada = ambiente.create_autorizacao()
    assert criada["estado"] == "ativa"
    assert ambiente.read_autorizacao() == {"autorizacao": criada}


def test_maquina_sem_autorizacao_devolve_nulo(ambiente: Ambiente) -> None:
    assert ambiente.read_autorizacao() == {"autorizacao": None}


def test_orcamento_menor_que_o_limite_e_recusado(ambiente: Ambiente) -> None:
    with pytest.raises(OperacaoRecusada, match="orcamento_menor_que_limite"):
        ambiente.create_autorizacao(limitePorCompraCentavos=500_000, orcamentoTotalCentavos=499_999)
    assert ambiente.read_autorizacao() == {"autorizacao": None}


def test_orcamento_igual_ao_limite_e_aceito(ambiente: Ambiente) -> None:
    assert ambiente.create_autorizacao(limitePorCompraCentavos=500_000, orcamentoTotalCentavos=500_000)


@pytest.mark.parametrize("segundos", [0, -1])
def test_validade_que_ja_passou_e_recusada(ambiente: Ambiente, segundos: int) -> None:
    with pytest.raises(OperacaoRecusada, match="validade_passada"):
        ambiente.create_autorizacao(validaAte=ambiente.get_instante(seconds=segundos))


def test_recusa_nao_derruba_a_autorizacao_ativa(ambiente: Ambiente) -> None:
    ativa = ambiente.create_autorizacao()
    with pytest.raises(OperacaoRecusada):
        ambiente.create_autorizacao(validaAte=ambiente.get_instante(seconds=-1))
    assert ambiente.read_autorizacao() == {"autorizacao": ativa}


def test_nova_autorizacao_revoga_a_anterior(ambiente: Ambiente) -> None:
    antiga = ambiente.create_autorizacao()
    nova = ambiente.create_autorizacao(limitePorCompraCentavos=100_000)
    registros = ambiente.repositorio._autorizacoes[("emp-alimentos-ficticia", "maq-m204")]
    assert [item.autorizacao.estado for item in registros] == ["revogada", "ativa"]
    assert registros[0].autorizacao.autorizacao_id == antiga["autorizacaoId"]
    assert registros[0].autorizacao.revogada_em == nova["criadaEm"]
    assert ambiente.verify_compra(valorCentavos=100_001)["decisao"] == "precisa_aprovacao"


def test_autorizacoes_simultaneas_deixam_so_uma_ativa(ambiente: Ambiente) -> None:
    with ThreadPoolExecutor(8) as executor:
        list(executor.map(lambda _: ambiente.create_autorizacao(), range(16)))
    registros = ambiente.repositorio._autorizacoes[("emp-alimentos-ficticia", "maq-m204")]
    assert len(registros) == 16
    assert [item.autorizacao.estado for item in registros].count("ativa") == 1


def test_autorizacao_vencida_aparece_como_expirada(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao(validaAte=ambiente.get_instante(hours=1))
    ambiente.agora += timedelta(hours=1)
    visivel = ambiente.read_autorizacao()["autorizacao"]
    assert visivel["estado"] == "expirada"


def test_cada_maquina_e_cada_empresa_tem_a_propria_autorizacao(ambiente: Ambiente) -> None:
    ativa = ambiente.create_autorizacao()
    ambiente.create_autorizacao(maquinaId="maq-outra")
    assert ambiente.read_autorizacao() == {"autorizacao": ativa}
    assert ambiente.read_autorizacao(empresaId="emp-outra") == {"autorizacao": None}


def test_registro_em_log_nao_leva_o_mandato(ambiente: Ambiente) -> None:
    ambiente.create_autorizacao()
    fechado = ambiente.verify_compra()["mandatoFechado"]
    guardado = ambiente.repositorio.get_ultima_autorizacao("emp-alimentos-ficticia", "maq-m204")
    assert guardado
    for texto in (str(ambiente.registros), repr(guardado)):
        assert guardado.mandato not in texto
        assert fechado not in texto
