from datetime import datetime

from sismo_mandatos.instante import is_vencida
from sismo_mandatos.repositorio import Repositorio
from sismo_mandatos.tipos import AutorizacaoDaMaquina, ConsultaMaquina


def read_autorizacao(consulta: ConsultaMaquina, repositorio: Repositorio, agora: datetime) -> AutorizacaoDaMaquina:
    registro = repositorio.get_ultima_autorizacao(consulta.empresa_id, consulta.maquina_id)
    if registro is None or registro.autorizacao.estado == "revogada":
        return AutorizacaoDaMaquina(autorizacao=None)
    autorizacao = registro.autorizacao
    if is_vencida(autorizacao.valida_ate, agora):
        autorizacao = autorizacao.model_copy(update={"estado": "expirada"})
    return AutorizacaoDaMaquina(autorizacao=autorizacao)
