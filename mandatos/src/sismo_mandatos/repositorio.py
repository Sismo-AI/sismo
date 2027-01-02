from datetime import datetime
from typing import Protocol

from sismo_mandatos.tipos import RegistroAprovacao, RegistroAutorizacao


class Repositorio(Protocol):
    def replace_autorizacao(self, nova: RegistroAutorizacao) -> None: ...

    def get_ultima_autorizacao(self, empresa_id: str, maquina_id: str) -> RegistroAutorizacao | None: ...

    def find_aprovacao_pendente(
        self, autorizacao: RegistroAutorizacao, chave_compra: str, agora: datetime
    ) -> RegistroAprovacao | None: ...

    def create_aprovacao(self, nova: RegistroAprovacao, agora: datetime) -> RegistroAprovacao | None: ...
