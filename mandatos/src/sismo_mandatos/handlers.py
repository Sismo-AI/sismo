import json
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from pydantic import ValidationError

from sismo_mandatos.create_autorizacao import create_autorizacao
from sismo_mandatos.mandato_ap2 import CartorioAp2, MandatoInvalido
from sismo_mandatos.read_autorizacao import read_autorizacao
from sismo_mandatos.repositorio import Repositorio
from sismo_mandatos.tipos import (
    ConsultaMaquina,
    Entrada,
    PedidoAutorizacao,
    PedidoVerificacao,
    Recusa,
    Relogio,
    Saida,
)
from sismo_mandatos.verify_compra import verify_compra

Handler = Callable[[Any, Any], dict[str, Any]]


class OperacaoRecusada(Exception):
    pass


def write_registro(registro: dict[str, str]) -> None:
    print(json.dumps({**registro, "servico": "mandatos", "dadosSimulados": True}, ensure_ascii=False))


@dataclass(frozen=True)
class Dependencias:
    cartorio: CartorioAp2
    repositorio: Repositorio
    get_agora: Relogio = lambda: datetime.now(UTC)
    write_registro: Callable[[dict[str, str]], None] = write_registro


def _create_handler[T: Entrada](
    operacao: str, formato: type[T], executar: Callable[[T], Saida | Recusa], dependencias: Dependencias
) -> Handler:
    def refuse(motivo: str) -> OperacaoRecusada:
        dependencias.write_registro({"evento": "operacao_recusada", "operacao": operacao, "motivo": motivo})
        return OperacaoRecusada(motivo)

    def handle(evento: Any, _contexto: Any) -> dict[str, Any]:
        try:
            pedido = formato.model_validate(evento)
        except ValidationError:
            raise refuse("pedido_invalido") from None
        try:
            resultado = executar(pedido)
        except MandatoInvalido:
            raise refuse("mandato_invalido") from None
        if isinstance(resultado, Recusa):
            raise refuse(resultado.motivo)
        return _to_resposta(resultado)

    return handle


def _to_resposta(resultado: Saida) -> dict[str, Any]:
    return resultado.model_dump(mode="json", by_alias=True, exclude_none=True)


def create_handler_criar_autorizacao(dependencias: Dependencias) -> Handler:
    def execute(pedido: PedidoAutorizacao) -> Saida | Recusa:
        resultado = create_autorizacao(
            pedido, dependencias.cartorio, dependencias.repositorio, dependencias.get_agora()
        )
        if not isinstance(resultado, Recusa):
            dependencias.write_registro(
                {
                    "evento": "autorizacao_criada",
                    "autorizacaoId": resultado.autorizacao_id,
                    "maquinaId": resultado.maquina_id,
                }
            )
        return resultado

    return _create_handler("criar_autorizacao", PedidoAutorizacao, execute, dependencias)


def create_handler_ver_autorizacao(dependencias: Dependencias) -> Handler:
    def execute(consulta: ConsultaMaquina) -> Saida:
        return read_autorizacao(consulta, dependencias.repositorio, dependencias.get_agora())

    handle = _create_handler("ver_autorizacao", ConsultaMaquina, execute, dependencias)
    return lambda evento, contexto: {"autorizacao": None, **handle(evento, contexto)}


def create_handler_verificar_compra(dependencias: Dependencias) -> Handler:
    def execute(pedido: PedidoVerificacao) -> Saida:
        decisao = verify_compra(pedido, dependencias.cartorio, dependencias.repositorio, dependencias.get_agora)
        dependencias.write_registro(
            {
                "evento": "compra_verificada",
                "chaveCompra": pedido.chave_compra,
                "decisao": decisao.decisao,
                "motivo": decisao.motivo,
                "autorizacaoId": decisao.autorizacao_id or "",
                "valorCentavos": str(pedido.valor_centavos),
            }
        )
        return decisao

    return _create_handler("verificar_compra", PedidoVerificacao, execute, dependencias)
