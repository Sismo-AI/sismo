from dataclasses import replace
from datetime import datetime
from threading import Lock

from sismo_mandatos.instante import parse_instante
from sismo_mandatos.tipos import RegistroAprovacao, RegistroAutorizacao


class RepositorioMemoria:
    def __init__(self) -> None:
        self._trava = Lock()
        self._autorizacoes: dict[tuple[str, str], list[RegistroAutorizacao]] = {}
        self._aprovacoes: dict[tuple[str, str], list[RegistroAprovacao]] = {}

    def replace_autorizacao(self, nova: RegistroAutorizacao) -> None:
        chave = (nova.autorizacao.empresa_id, nova.autorizacao.maquina_id)
        with self._trava:
            anteriores = [_revoke(item, nova.autorizacao.criada_em) for item in self._autorizacoes.get(chave, [])]
            self._autorizacoes[chave] = [*anteriores, nova]

    def get_ultima_autorizacao(self, empresa_id: str, maquina_id: str) -> RegistroAutorizacao | None:
        with self._trava:
            return self._get_ultima(empresa_id, maquina_id)

    def find_aprovacao_pendente(
        self, autorizacao: RegistroAutorizacao, chave_compra: str, agora: datetime
    ) -> RegistroAprovacao | None:
        dados = autorizacao.autorizacao
        with self._trava:
            return self._find_pendente(dados.empresa_id, chave_compra, dados.autorizacao_id, agora)

    def create_aprovacao(self, nova: RegistroAprovacao, agora: datetime) -> RegistroAprovacao | None:
        aprovacao = nova.aprovacao
        with self._trava:
            ultima = self._get_ultima(aprovacao.empresa_id, aprovacao.maquina_id)
            if ultima is None or ultima.autorizacao.estado != "ativa":
                return None
            if ultima.autorizacao.autorizacao_id != nova.autorizacao_id:
                return None
            existente = self._find_pendente(aprovacao.empresa_id, aprovacao.chave_compra, nova.autorizacao_id, agora)
            if existente:
                return existente
            self._aprovacoes.setdefault((aprovacao.empresa_id, aprovacao.chave_compra), []).append(nova)
            return nova

    def _get_ultima(self, empresa_id: str, maquina_id: str) -> RegistroAutorizacao | None:
        registros = self._autorizacoes.get((empresa_id, maquina_id))
        return registros[-1] if registros else None

    def _find_pendente(
        self, empresa_id: str, chave_compra: str, autorizacao_id: str, agora: datetime
    ) -> RegistroAprovacao | None:
        for registro in reversed(self._aprovacoes.get((empresa_id, chave_compra), [])):
            if registro.autorizacao_id == autorizacao_id and agora < parse_instante(registro.aprovacao.expira_em):
                return registro
        return None


def _revoke(registro: RegistroAutorizacao, instante: str) -> RegistroAutorizacao:
    if registro.autorizacao.estado == "revogada":
        return registro
    revogada = registro.autorizacao.model_copy(update={"estado": "revogada", "revogada_em": instante})
    return replace(registro, autorizacao=revogada)
