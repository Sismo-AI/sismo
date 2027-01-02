import json
from dataclasses import dataclass, field
from typing import Any, Protocol

import boto3


@dataclass
class EstadoChamado:
    empresa_id: str
    maquina_id: str
    chamado_id: str
    ativo: bool = True
    pedidos_por_tipo: dict[str, dict[str, str]] = field(default_factory=dict)
    laudo: dict[str, Any] | None = None
    trecho_manual: dict[str, Any] | None = None
    plano_decisao: dict[str, Any] | None = None
    eventos_concluidos: list[str] = field(default_factory=list)
    tentativas: int = 0
    causa_inicial: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "empresaId": self.empresa_id,
            "maquinaId": self.maquina_id,
            "chamadoId": self.chamado_id,
            "ativo": self.ativo,
            "pedidosPorTipo": self.pedidos_por_tipo,
            "laudo": self.laudo,
            "trechoManual": self.trecho_manual,
            "planoDecisao": self.plano_decisao,
            "eventosConcluidos": self.eventos_concluidos,
            "tentativas": self.tentativas,
            "causaInicial": self.causa_inicial,
        }

    @classmethod
    def from_dict(cls, dados: dict[str, Any]) -> "EstadoChamado":
        return cls(
            empresa_id=str(dados["empresaId"]),
            maquina_id=str(dados["maquinaId"]),
            chamado_id=str(dados["chamadoId"]),
            ativo=bool(dados.get("ativo", True)),
            pedidos_por_tipo=dict(dados.get("pedidosPorTipo") or {}),
            laudo=dados.get("laudo"),
            trecho_manual=dados.get("trechoManual"),
            plano_decisao=dados.get("planoDecisao"),
            eventos_concluidos=list(dados.get("eventosConcluidos") or []),
            tentativas=int(dados.get("tentativas") or 0),
            causa_inicial=str(dados.get("causaInicial") or ""),
        )


class RepositorioEstadoAgente(Protocol):
    def get_estado_chamado(self, empresa_id: str, chamado_id: str) -> EstadoChamado | None: ...

    def save_estado_chamado(self, estado: EstadoChamado) -> None: ...

    def find_chamado_ativo_maquina(self, empresa_id: str, maquina_id: str) -> str | None: ...

    def get_resposta_chat(
        self,
        empresa_id: str,
        chamado_id: str,
        mensagem_id: str,
    ) -> dict[str, str] | None: ...

    def save_resposta_chat(
        self,
        empresa_id: str,
        chamado_id: str,
        mensagem_id: str,
        resposta: dict[str, str],
    ) -> None: ...


class RepositorioEstadoMemoria:
    def __init__(self) -> None:
        self._estados: dict[tuple[str, str], EstadoChamado] = {}
        self._ativos_maquina: dict[tuple[str, str], str] = {}
        self._respostas_chat: dict[tuple[str, str, str], dict[str, str]] = {}

    def get_estado_chamado(self, empresa_id: str, chamado_id: str) -> EstadoChamado | None:
        estado = self._estados.get((empresa_id, chamado_id))
        if estado is None:
            return None
        return EstadoChamado.from_dict(json.loads(json.dumps(estado.to_dict())))

    def save_estado_chamado(self, estado: EstadoChamado) -> None:
        copia = EstadoChamado.from_dict(json.loads(json.dumps(estado.to_dict())))
        self._estados[(copia.empresa_id, copia.chamado_id)] = copia
        chave_maquina = (copia.empresa_id, copia.maquina_id)
        if copia.ativo:
            self._ativos_maquina[chave_maquina] = copia.chamado_id
        elif self._ativos_maquina.get(chave_maquina) == copia.chamado_id:
            self._ativos_maquina.pop(chave_maquina, None)

    def find_chamado_ativo_maquina(self, empresa_id: str, maquina_id: str) -> str | None:
        return self._ativos_maquina.get((empresa_id, maquina_id))

    def get_resposta_chat(
        self,
        empresa_id: str,
        chamado_id: str,
        mensagem_id: str,
    ) -> dict[str, str] | None:
        resposta = self._respostas_chat.get((empresa_id, chamado_id, mensagem_id))
        return dict(resposta) if resposta is not None else None

    def save_resposta_chat(
        self,
        empresa_id: str,
        chamado_id: str,
        mensagem_id: str,
        resposta: dict[str, str],
    ) -> None:
        self._respostas_chat[(empresa_id, chamado_id, mensagem_id)] = dict(resposta)


class RepositorioEstadoDynamoDb:
    def __init__(
        self,
        nome_tabela: str,
        *,
        cliente_dynamodb: Any | None = None,
    ) -> None:
        self._nome_tabela = nome_tabela
        self._cliente_dynamodb = cliente_dynamodb or boto3.client("dynamodb")

    def get_estado_chamado(self, empresa_id: str, chamado_id: str) -> EstadoChamado | None:
        resposta = self._cliente_dynamodb.get_item(
            TableName=self._nome_tabela,
            Key={
                "pk": {"S": f"EMP#{empresa_id}#CHA#{chamado_id}"},
                "sk": {"S": "ESTADO"},
            },
        )
        item = resposta.get("Item")
        if not item:
            return None
        payload = json.loads(str(item["payloadJson"]["S"]))
        return EstadoChamado.from_dict(payload)

    def save_estado_chamado(self, estado: EstadoChamado) -> None:
        self._cliente_dynamodb.put_item(
            TableName=self._nome_tabela,
            Item={
                "pk": {"S": f"EMP#{estado.empresa_id}#CHA#{estado.chamado_id}"},
                "sk": {"S": "ESTADO"},
                "payloadJson": {"S": json.dumps(estado.to_dict(), ensure_ascii=False)},
            },
        )
        chave_maquina = {
            "pk": {"S": f"EMP#{estado.empresa_id}#MAQ#{estado.maquina_id}"},
            "sk": {"S": "ATIVO"},
        }
        if estado.ativo:
            self._cliente_dynamodb.put_item(
                TableName=self._nome_tabela,
                Item={**chave_maquina, "chamadoId": {"S": estado.chamado_id}},
            )
        else:
            self._cliente_dynamodb.delete_item(TableName=self._nome_tabela, Key=chave_maquina)

    def find_chamado_ativo_maquina(self, empresa_id: str, maquina_id: str) -> str | None:
        resposta = self._cliente_dynamodb.get_item(
            TableName=self._nome_tabela,
            Key={
                "pk": {"S": f"EMP#{empresa_id}#MAQ#{maquina_id}"},
                "sk": {"S": "ATIVO"},
            },
        )
        item = resposta.get("Item")
        if not item:
            return None
        return str(item["chamadoId"]["S"])

    def get_resposta_chat(
        self,
        empresa_id: str,
        chamado_id: str,
        mensagem_id: str,
    ) -> dict[str, str] | None:
        resposta = self._cliente_dynamodb.get_item(
            TableName=self._nome_tabela,
            Key={
                "pk": {"S": f"EMP#{empresa_id}#CHA#{chamado_id}"},
                "sk": {"S": f"CHAT#{mensagem_id}"},
            },
        )
        item = resposta.get("Item")
        if not item:
            return None
        dados = json.loads(str(item["payloadJson"]["S"]))
        return {"mensagemId": str(dados["mensagemId"]), "texto": str(dados["texto"])}

    def save_resposta_chat(
        self,
        empresa_id: str,
        chamado_id: str,
        mensagem_id: str,
        resposta: dict[str, str],
    ) -> None:
        self._cliente_dynamodb.put_item(
            TableName=self._nome_tabela,
            Item={
                "pk": {"S": f"EMP#{empresa_id}#CHA#{chamado_id}"},
                "sk": {"S": f"CHAT#{mensagem_id}"},
                "payloadJson": {"S": json.dumps(resposta, ensure_ascii=False)},
            },
        )
