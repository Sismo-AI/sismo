import math
import re
from collections.abc import Mapping
from pathlib import PurePosixPath
from typing import TYPE_CHECKING, Any, Protocol
from urllib.parse import unquote, urlparse

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from sismo_agente.manual.rag_local import RagLocalPaginado
from sismo_agente.manual.repositorio_manual import sanitize_texto_dado, validate_confianca_minima
from sismo_agente.tipos import PaginaManual, ResultadoConsultaManual, TrechoManualRecuperado

if TYPE_CHECKING:
    from mypy_boto3_bedrock_agent_runtime import AgentsforBedrockRuntimeClient

TAMANHO_MAXIMO_DOCUMENTO = 120
PADRAO_CAMINHO_WINDOWS = re.compile(r"^[a-zA-Z]:[\\/]")
PADRAO_ESQUEMA_URI = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.-]*://")


class ClienteBedrockAgentRuntime(Protocol):
    def retrieve(
        self,
        *,
        knowledgeBaseId: str,
        retrievalQuery: dict[str, str],
        retrievalConfiguration: dict[str, Any],
    ) -> Mapping[str, Any]: ...


class AdaptadorBoto3BedrockRuntime:
    def __init__(self, cliente: "AgentsforBedrockRuntimeClient") -> None:
        self._cliente = cliente

    def retrieve(
        self,
        *,
        knowledgeBaseId: str,
        retrievalQuery: dict[str, str],
        retrievalConfiguration: dict[str, Any],
    ) -> Mapping[str, Any]:
        resposta = self._cliente.retrieve(
            knowledgeBaseId=knowledgeBaseId,
            retrievalQuery={"text": retrievalQuery["text"]},
            retrievalConfiguration={
                "vectorSearchConfiguration": {
                    "numberOfResults": int(retrievalConfiguration["vectorSearchConfiguration"]["numberOfResults"]),
                }
            },
        )
        return dict(resposta)


def extract_documento(metadata: Mapping[str, Any], location: Mapping[str, Any]) -> str | None:
    candidatos: list[object] = [
        metadata.get("x-amz-bedrock-kb-source-uri"),
        metadata.get("documento"),
    ]
    s3_location = location.get("s3Location")
    if isinstance(s3_location, Mapping):
        candidatos.append(s3_location.get("uri"))
    for candidato in candidatos:
        if isinstance(candidato, str):
            normalizado = normalize_nome_documento(candidato)
            if normalizado is not None:
                return normalizado
    return None


def normalize_nome_documento(valor: str) -> str | None:
    limpo = sanitize_texto_dado(valor)
    if not limpo:
        return None
    if PADRAO_CAMINHO_WINDOWS.match(limpo):
        caminho = limpo.replace("\\", "/")
    elif PADRAO_ESQUEMA_URI.match(limpo):
        caminho = unquote(urlparse(limpo).path).replace("\\", "/")
    else:
        caminho = limpo.replace("\\", "/")
    nome = sanitize_texto_dado(PurePosixPath(caminho).name)
    if not nome or nome in {".", "..", "/"} or len(nome) > TAMANHO_MAXIMO_DOCUMENTO:
        return None
    return nome


def extract_pagina(metadata: Mapping[str, Any]) -> int | None:
    for chave in ("x-amz-bedrock-kb-document-page-number", "pagina"):
        bruto = metadata.get(chave)
        pagina = parse_numero_pagina(bruto)
        if pagina is not None:
            return pagina
    return None


def parse_numero_pagina(valor: object) -> int | None:
    if isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        return valor if valor >= 1 else None
    if isinstance(valor, float):
        return int(valor) if math.isfinite(valor) and valor.is_integer() and valor >= 1 else None
    if isinstance(valor, str):
        texto = valor.strip()
        if not texto:
            return None
        try:
            numero = float(texto)
        except ValueError:
            return None
        return int(numero) if math.isfinite(numero) and numero.is_integer() and numero >= 1 else None
    return None


def extract_pontuacao(item: Mapping[str, Any]) -> float:
    bruto = item.get("score")
    if isinstance(bruto, bool) or not isinstance(bruto, (int, float)):
        return 0.0
    valor = float(bruto)
    if not math.isfinite(valor):
        return 0.0
    return round(min(1.0, max(0.0, valor)), 4)


def extract_codigos_peca(metadata: Mapping[str, Any]) -> tuple[str, ...] | None:
    bruto = metadata.get("codigos_peca_citados")
    if isinstance(bruto, list) and all(isinstance(item, str) for item in bruto):
        return tuple(limpo for item in bruto if (limpo := sanitize_texto_dado(item)))
    return None


class RagBedrockKnowledgeBase:
    def __init__(
        self,
        knowledge_base_id: str,
        cliente: ClienteBedrockAgentRuntime | None = None,
        fallback_local: RagLocalPaginado | None = None,
        regiao_aws: str | None = None,
        numero_resultados: int = 3,
    ) -> None:
        if isinstance(numero_resultados, bool) or not isinstance(numero_resultados, int) or numero_resultados < 1:
            raise ValueError("Número de resultados deve ser um inteiro positivo.")
        self._knowledge_base_id = knowledge_base_id
        self._cliente = cliente
        self._fallback_local = fallback_local
        self._regiao_aws = regiao_aws
        self._numero_resultados = numero_resultados

    def _get_cliente(self) -> ClienteBedrockAgentRuntime:
        if self._cliente is None:
            cliente_boto = (
                boto3.client("bedrock-agent-runtime", region_name=self._regiao_aws)
                if self._regiao_aws
                else boto3.client("bedrock-agent-runtime")
            )
            self._cliente = AdaptadorBoto3BedrockRuntime(cliente_boto)
        return self._cliente

    def search_manual(
        self,
        maquina_id: str,
        consulta: str,
        confianca_minima: float = 0.65,
    ) -> ResultadoConsultaManual:
        if not validate_confianca_minima(confianca_minima):
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Limiar de confiança inválido.",
            )
        maquina_id_limpo = maquina_id.strip()
        if not maquina_id_limpo:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Identificador da máquina não informado.",
            )
        consulta_limpa = consulta.strip()
        if not consulta_limpa:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Consulta ao manual vazia.",
            )
        if not self._knowledge_base_id.strip():
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Base de conhecimento do manual não configurada.",
            )

        try:
            resposta = self._get_cliente().retrieve(
                knowledgeBaseId=self._knowledge_base_id,
                retrievalQuery={"text": consulta_limpa},
                retrievalConfiguration={
                    "vectorSearchConfiguration": {
                        "numberOfResults": self._numero_resultados,
                    }
                },
            )
        except (ClientError, BotoCoreError, OSError, RuntimeError, ValueError):
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Falha ao consultar a base de manuais.",
            )

        resultados_brutos = resposta.get("retrievalResults")
        if not isinstance(resultados_brutos, list) or not resultados_brutos:
            return ResultadoConsultaManual(
                encontrado=False,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Nenhum trecho do manual encontrado na base de conhecimento.",
            )

        melhor_trecho: TrechoManualRecuperado | None = None
        melhor_pontuacao = -1.0
        houve_candidato_incompleto = False

        for item in resultados_brutos:
            if not isinstance(item, Mapping):
                continue
            metadata_bruta = item.get("metadata")
            metadata: Mapping[str, Any] = metadata_bruta if isinstance(metadata_bruta, Mapping) else {}
            maquina_meta = metadata.get("maquinaId")
            if maquina_meta is not None and (
                not isinstance(maquina_meta, str) or maquina_meta.strip() != maquina_id_limpo
            ):
                continue
            content_bruto = item.get("content")
            content: Mapping[str, Any] = content_bruto if isinstance(content_bruto, Mapping) else {}
            texto_bruto = content.get("text")
            if not isinstance(texto_bruto, str):
                continue
            texto_sanitizado = sanitize_texto_dado(texto_bruto)
            if not texto_sanitizado:
                continue

            location_bruta = item.get("location")
            location: Mapping[str, Any] = location_bruta if isinstance(location_bruta, Mapping) else {}
            documento = extract_documento(metadata, location)
            pagina = extract_pagina(metadata)
            pagina_fallback: PaginaManual | None = None

            if self._fallback_local is not None:
                if pagina is None:
                    candidato = self._fallback_local.find_pagina_por_trecho(maquina_id_limpo, texto_sanitizado)
                    if candidato is not None and (documento is None or documento == candidato.documento):
                        pagina_fallback = candidato
                        pagina = candidato.pagina
                        if documento is None:
                            documento = candidato.documento
                elif documento is None:
                    candidato = self._fallback_local.find_pagina_por_trecho(maquina_id_limpo, texto_sanitizado)
                    if candidato is not None and candidato.pagina == pagina:
                        pagina_fallback = candidato
                        documento = candidato.documento
                else:
                    pagina_fallback = self._fallback_local.get_pagina(maquina_id_limpo, documento, pagina)

            if documento is None or pagina is None:
                houve_candidato_incompleto = True
                continue

            titulo_bruto = metadata.get("titulo_secao")
            titulo_secao = (
                sanitize_texto_dado(titulo_bruto)
                if isinstance(titulo_bruto, str) and sanitize_texto_dado(titulo_bruto)
                else (pagina_fallback.titulo_secao if pagina_fallback is not None else "")
            )
            codigos_meta = extract_codigos_peca(metadata)
            codigos_peca = (
                codigos_meta
                if codigos_meta is not None
                else (pagina_fallback.codigos_peca_citados if pagina_fallback is not None else ())
            )
            pontuacao = extract_pontuacao(item)
            if pontuacao > melhor_pontuacao:
                melhor_pontuacao = pontuacao
                melhor_trecho = TrechoManualRecuperado(
                    documento=documento,
                    pagina=pagina,
                    titulo_secao=titulo_secao,
                    texto=texto_sanitizado,
                    confianca=pontuacao,
                    codigos_peca_citados=codigos_peca,
                )

        if melhor_trecho is None:
            motivo = (
                "Trecho do manual sem referência de documento ou página."
                if houve_candidato_incompleto
                else "Nenhum trecho do manual encontrado na base de conhecimento."
            )
            return ResultadoConsultaManual(
                encontrado=houve_candidato_incompleto,
                confiavel=False,
                trecho=None,
                motivo_incerteza=motivo,
            )

        if melhor_trecho.confianca < confianca_minima:
            return ResultadoConsultaManual(
                encontrado=True,
                confiavel=False,
                trecho=None,
                motivo_incerteza="Nenhum trecho do manual atingiu confiança suficiente.",
            )

        return ResultadoConsultaManual(
            encontrado=True,
            confiavel=True,
            trecho=melhor_trecho,
            motivo_incerteza=None,
        )
