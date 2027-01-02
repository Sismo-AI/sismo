import asyncio
import json
import logging
from typing import Any

import boto3
import uvicorn
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from sismo_agente.clientes.adaptadores_aws import (
    ClientePagamentosLambda,
    ClienteSensorLambda,
    ClienteVendedorHttp,
    RegistradorHistoricoDynamoDb,
)
from sismo_agente.clientes.portas import validate_payload_contrato
from sismo_agente.config import ConfigAgente, load_config_agente
from sismo_agente.manual.rag_bedrock import AdaptadorBoto3BedrockRuntime, RagBedrockKnowledgeBase
from sismo_agente.manual.rag_local import RagLocalPaginado
from sismo_agente.manual.repositorio_manual import RepositorioManual
from sismo_agente.orquestrador.agente_strands import RedatorStrandsBedrock
from sismo_agente.orquestrador.fluxo_chamado import OrquestradorChamados
from sismo_agente.orquestrador.repositorio_estado import RepositorioEstadoDynamoDb
from sismo_agente.tipos import ResultadoConsultaManual

logger = logging.getLogger("sismo_agente.entrypoint")


class _RepositorioManualComLimiar:
    def __init__(self, interno: RepositorioManual, confianca_minima: float) -> None:
        self._interno = interno
        self._confianca_minima = confianca_minima

    def search_manual(
        self,
        maquina_id: str,
        consulta: str,
        confianca_minima: float = 0.65,
    ) -> ResultadoConsultaManual:
        del confianca_minima
        return self._interno.search_manual(maquina_id, consulta, confianca_minima=self._confianca_minima)


def build_orquestrador_padrao(config: ConfigAgente) -> OrquestradorChamados:
    manual_local = RagLocalPaginado(caminho_manual=config.manual_caminho_local)
    repositorio_manual: RepositorioManual = _RepositorioManualComLimiar(manual_local, config.rag_confianca_minima)
    fallback_manual: RepositorioManual | None = None
    if config.bedrock_knowledge_base_id is not None:
        cliente_bedrock = boto3.client("bedrock-agent-runtime", region_name=config.aws_region)
        adaptador_bedrock = AdaptadorBoto3BedrockRuntime(cliente_bedrock)
        rag_bedrock = RagBedrockKnowledgeBase(
            knowledge_base_id=config.bedrock_knowledge_base_id,
            cliente=adaptador_bedrock,
            fallback_local=manual_local,
            regiao_aws=config.aws_region,
        )
        repositorio_manual = _RepositorioManualComLimiar(rag_bedrock, config.rag_confianca_minima)
        fallback_manual = _RepositorioManualComLimiar(manual_local, config.rag_confianca_minima)

    cliente_lambda = boto3.client("lambda", region_name=config.aws_region)
    cliente_dynamodb = boto3.client("dynamodb", region_name=config.aws_region)

    return OrquestradorChamados(
        repositorio_manual=repositorio_manual,
        fallback_manual=fallback_manual,
        cliente_vendedor=ClienteVendedorHttp(config.vendedor_url),
        cliente_pagamentos=ClientePagamentosLambda(
            config.pagamentos_funcao_comprar,
            cliente_lambda=cliente_lambda,
        ),
        cliente_sensor=ClienteSensorLambda(
            config.sensor_funcao_ler_medida,
            cliente_lambda=cliente_lambda,
        ),
        registrador_historico=RegistradorHistoricoDynamoDb(
            config.historico_tabela,
            cliente_dynamodb=cliente_dynamodb,
        ),
        repositorio_estado=RepositorioEstadoDynamoDb(
            config.agente_tabela_estado,
            cliente_dynamodb=cliente_dynamodb,
        ),
        redator=RedatorStrandsBedrock(model_id=config.bedrock_model_id),
    )


def create_app(orquestrador: OrquestradorChamados | None = None) -> Starlette:
    config = load_config_agente()
    orq_instancia = orquestrador
    tasks_ativas: set[asyncio.Task[None]] = set()

    def _get_orquestrador() -> OrquestradorChamados:
        nonlocal orq_instancia
        if orq_instancia is None:
            orq_instancia = build_orquestrador_padrao(config)
        return orq_instancia

    async def _executar_retomada_background(dados: dict[str, Any]) -> None:
        chamado_id = str(dados.get("chamadoId", ""))
        evento_id = str(dados.get("eventoId", ""))
        try:
            await asyncio.to_thread(_get_orquestrador().process_retomada, dados)
        except Exception:
            logger.exception("Falha ao processar retomada em segundo plano chamado=%s evento=%s", chamado_id, evento_id)

    async def ping(_request: Request) -> Response:
        return JSONResponse({"status": "Healthy"}, status_code=200)

    async def invocations(request: Request) -> Response:
        try:
            corpo_bruto = await request.json()
        except (json.JSONDecodeError, ValueError):
            return JSONResponse({"erro": "Corpo da requisição não é JSON válido."}, status_code=400)

        erro_schema = validate_payload_contrato("chamada-agente.schema.json", corpo_bruto)
        if erro_schema is not None or not isinstance(corpo_bruto, dict):
            return JSONResponse(
                {"erro": erro_schema or "Payload de chamada ao agente inválido."},
                status_code=400,
            )

        tipo = corpo_bruto["tipo"]
        dados = corpo_bruto["dados"]
        if not isinstance(dados, dict):
            return JSONResponse({"erro": "Campo dados deve ser um objeto JSON."}, status_code=400)

        if tipo == "retomada":
            erro_retomada = validate_payload_contrato("retomada-chamado.schema.json", dados)
            if erro_retomada is not None:
                return JSONResponse({"erro": erro_retomada}, status_code=400)
            task = asyncio.create_task(_executar_retomada_background(dados))
            tasks_ativas.add(task)
            task.add_done_callback(tasks_ativas.discard)
            return JSONResponse({"aceito": True}, status_code=202)

        if tipo == "alerta":
            try:
                resultado = await asyncio.to_thread(_get_orquestrador().process_alerta, dados)
            except Exception:
                logger.exception("Falha ao processar alerta chamado=%s", str(dados.get("chamadoId", "")))
                return JSONResponse({"erro": "Falha interna ao processar o alerta."}, status_code=500)
            return JSONResponse(
                {
                    "status": resultado.status,
                    "chamadoId": resultado.chamado_id,
                    "detalhe": resultado.detalhe,
                },
                status_code=200,
            )

        try:
            resposta_chat = await asyncio.to_thread(_get_orquestrador().process_chat, dados)
        except ValueError as exc:
            return JSONResponse({"erro": str(exc)}, status_code=400)
        except Exception:
            logger.exception("Falha ao processar chat chamado=%s", str(dados.get("chamadoId", "")))
            return JSONResponse({"erro": "Falha interna ao processar a mensagem."}, status_code=500)

        return JSONResponse(resposta_chat, status_code=200)

    app = Starlette(
        routes=[
            Route("/ping", ping, methods=["GET"]),
            Route("/invocations", invocations, methods=["POST"]),
        ]
    )
    app.state.tasks_ativas = tasks_ativas
    return app


def main() -> None:
    config = load_config_agente()
    app = create_app()
    uvicorn.run(app, host=config.host, port=config.port)


if __name__ == "__main__":
    main()
