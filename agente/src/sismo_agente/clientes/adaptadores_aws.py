import json
from collections.abc import Mapping
from typing import Any

import boto3
import httpx
from botocore.exceptions import ClientError

from sismo_agente.clientes.portas import (
    ResultadoOfertas,
    ResultadoOperacao,
    convert_oferta_catalogo,
    validate_payload_contrato,
)


def _decode_payload_lambda(resposta: Mapping[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    if resposta.get("FunctionError"):
        return None, f"Função Lambda retornou erro: {resposta['FunctionError']}"
    corpo = resposta.get("Payload")
    if corpo is None:
        return None, "Resposta Lambda sem payload."
    texto = corpo.read().decode("utf-8") if hasattr(corpo, "read") else str(corpo)
    try:
        decodificado = json.loads(texto)
    except json.JSONDecodeError:
        return None, "Payload Lambda não é JSON válido."
    if not isinstance(decodificado, dict):
        return None, "Payload Lambda deve ser um objeto JSON."
    return decodificado, None


class ClienteVendedorHttp:
    def __init__(
        self,
        url_base: str,
        *,
        cliente_http: httpx.Client | None = None,
        timeout_segundos: float = 10.0,
    ) -> None:
        self._url_base = url_base.rstrip("/")
        self._cliente_http = cliente_http or httpx.Client(timeout=timeout_segundos)

    def list_ofertas(self, codigo_peca: str | None = None) -> ResultadoOfertas:
        params: dict[str, str] = {}
        if codigo_peca is not None and codigo_peca.strip() != "":
            params["codigoPeca"] = codigo_peca
        try:
            resposta = self._cliente_http.get(f"{self._url_base}/ofertas", params=params)
        except httpx.HTTPError as exc:
            return ResultadoOfertas(ok=False, erro=f"Falha ao consultar vendedor: {exc}")
        if resposta.status_code != 200:
            return ResultadoOfertas(
                ok=False,
                erro=f"Vendedor retornou HTTP {resposta.status_code}.",
            )
        try:
            corpo = resposta.json()
        except ValueError:
            return ResultadoOfertas(ok=False, erro="Resposta do vendedor não é JSON válido.")
        erro = validate_payload_contrato("lista-ofertas.schema.json", corpo)
        if erro is not None:
            return ResultadoOfertas(ok=False, erro=erro)
        ofertas = tuple(convert_oferta_catalogo(item) for item in corpo["ofertas"])
        return ResultadoOfertas(ok=True, ofertas=ofertas)


class ClientePagamentosLambda:
    def __init__(
        self,
        nome_funcao: str,
        *,
        cliente_lambda: Any | None = None,
    ) -> None:
        self._nome_funcao = nome_funcao
        self._cliente_lambda = cliente_lambda or boto3.client("lambda")

    def create_compra(self, pedido: dict[str, str]) -> ResultadoOperacao:
        erro_entrada = validate_payload_contrato("pedido-compra.schema.json", pedido)
        if erro_entrada is not None:
            return ResultadoOperacao(ok=False, erro=erro_entrada)
        try:
            resposta = self._cliente_lambda.invoke(
                FunctionName=self._nome_funcao,
                InvocationType="RequestResponse",
                Payload=json.dumps(pedido).encode("utf-8"),
            )
        except Exception as exc:
            return ResultadoOperacao(ok=False, erro=f"Falha ao invocar pagamentos: {exc}")
        dados, erro_decode = _decode_payload_lambda(resposta)
        if erro_decode is not None or dados is None:
            return ResultadoOperacao(ok=False, erro=erro_decode or "Resposta vazia de pagamentos.")
        erro_saida = validate_payload_contrato("resultado-compra.schema.json", dados)
        if erro_saida is not None:
            return ResultadoOperacao(ok=False, erro=erro_saida)
        return ResultadoOperacao(ok=True, dados=dados)


class ClienteSensorLambda:
    def __init__(
        self,
        nome_funcao: str,
        *,
        cliente_lambda: Any | None = None,
    ) -> None:
        self._nome_funcao = nome_funcao
        self._cliente_lambda = cliente_lambda or boto3.client("lambda")

    def read_leitura(self, empresa_id: str, maquina_id: str) -> ResultadoOperacao:
        consulta = {"empresaId": empresa_id, "maquinaId": maquina_id}
        erro_entrada = validate_payload_contrato("consulta-maquina.schema.json", consulta)
        if erro_entrada is not None:
            return ResultadoOperacao(ok=False, erro=erro_entrada)
        try:
            resposta = self._cliente_lambda.invoke(
                FunctionName=self._nome_funcao,
                InvocationType="RequestResponse",
                Payload=json.dumps(consulta).encode("utf-8"),
            )
        except Exception as exc:
            return ResultadoOperacao(ok=False, erro=f"Falha ao invocar sensor: {exc}")
        dados, erro_decode = _decode_payload_lambda(resposta)
        if erro_decode is not None or dados is None:
            return ResultadoOperacao(ok=False, erro=erro_decode or "Resposta vazia do sensor.")
        if "erro" in dados and validate_payload_contrato("recusa-consulta.schema.json", dados) is None:
            return ResultadoOperacao(
                ok=False,
                erro=f"Consulta ao sensor recusada: {dados['erro']}.",
            )
        erro_saida = validate_payload_contrato("leitura.schema.json", dados)
        if erro_saida is not None:
            return ResultadoOperacao(ok=False, erro=erro_saida)
        return ResultadoOperacao(ok=True, dados=dados)


class RegistradorHistoricoDynamoDb:
    def __init__(
        self,
        nome_tabela: str,
        *,
        cliente_dynamodb: Any | None = None,
    ) -> None:
        self._nome_tabela = nome_tabela
        self._cliente_dynamodb = cliente_dynamodb or boto3.client("dynamodb")

    def record_evento(self, evento: dict[str, Any]) -> ResultadoOperacao:
        erro_entrada = validate_payload_contrato("evento-chamado.schema.json", evento)
        if erro_entrada is not None:
            return ResultadoOperacao(ok=False, erro=erro_entrada)
        item: dict[str, Any] = {
            "empresaId": {"S": str(evento["empresaId"])},
            "chamadoId": {"S": str(evento["chamadoId"])},
            "maquinaId": {"S": str(evento["maquinaId"])},
            "eventoId": {"S": str(evento["eventoId"])},
            "instante": {"S": str(evento["instante"])},
            "origem": {"S": str(evento["origem"])},
            "etapa": {"S": str(evento["etapa"])},
            "descricao": {"S": str(evento["descricao"])},
            "payloadJson": {"S": json.dumps(evento, ensure_ascii=False)},
        }
        try:
            self._cliente_dynamodb.put_item(
                TableName=self._nome_tabela,
                Item=item,
                ConditionExpression="attribute_not_exists(eventoId)",
            )
        except ClientError as exc:
            codigo = exc.response.get("Error", {}).get("Code")
            if codigo == "ConditionalCheckFailedException":
                return ResultadoOperacao(ok=True, dados=evento)
            return ResultadoOperacao(ok=False, erro=f"Falha ao gravar histórico: {codigo or 'desconhecido'}.")
        except Exception as exc:
            return ResultadoOperacao(ok=False, erro=f"Falha ao gravar histórico: {exc}")
        return ResultadoOperacao(ok=True, dados=evento)
