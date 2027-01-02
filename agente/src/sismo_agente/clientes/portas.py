import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

from sismo_agente.decisao.avaliar_decisao import OfertaCatalogo

DIR_SCHEMAS = Path(__file__).resolve().parent.parent / "schemas"
BASE_URI_SCHEMAS = "https://sismo.example/contratos/"


@dataclass(frozen=True)
class ResultadoOperacao:
    ok: bool
    dados: dict[str, Any] | None = None
    erro: str | None = None


@dataclass(frozen=True)
class ResultadoOfertas:
    ok: bool
    ofertas: tuple[OfertaCatalogo, ...] = ()
    erro: str | None = None


def format_instante_utc_ms(valor: datetime) -> str:
    if valor.tzinfo is None or valor.utcoffset() is None:
        raise ValueError("Instante deve incluir fuso horário.")
    utc = valor.astimezone(UTC)
    milissegundos = utc.microsecond // 1000
    return f"{utc.strftime('%Y-%m-%dT%H:%M:%S')}.{milissegundos:03d}Z"


def _is_data_iso_valida(valor: object) -> bool:
    if not isinstance(valor, str) or not valor.endswith("Z"):
        return False
    normalizado = f"{valor[:-1]}+00:00"
    try:
        instante = datetime.fromisoformat(normalizado)
    except ValueError:
        return False
    return instante.tzinfo is not None and instante.utcoffset() is not None


def _build_format_checker() -> FormatChecker:
    checker = FormatChecker(formats=Draft202012Validator.FORMAT_CHECKER.checkers.keys())

    @checker.checks("date-time")
    def _check_date_time(instancia: object) -> bool:
        return _is_data_iso_valida(instancia)

    return checker


def load_registro_schemas(dir_schemas: Path = DIR_SCHEMAS) -> tuple[Registry[Any], dict[str, dict[str, Any]]]:
    recursos: list[tuple[str, Resource[Any]]] = []
    esquemas: dict[str, dict[str, Any]] = {}
    for caminho in sorted(dir_schemas.glob("*.schema.json")):
        conteudo = json.loads(caminho.read_text(encoding="utf-8"))
        identificador = conteudo.get("$id", f"{BASE_URI_SCHEMAS}{caminho.name}")
        recurso: Resource[Any] = Resource.from_contents(conteudo, default_specification=DRAFT202012)
        recursos.append((identificador, recurso))
        esquemas[caminho.name] = conteudo
    return Registry().with_resources(recursos), esquemas


def _validate_prefixos_chamado(payload: dict[str, Any]) -> str | None:
    chamado_id = payload.get("chamadoId")
    if not isinstance(chamado_id, str) or not chamado_id:
        return None
    prefixo = f"{chamado_id}:"
    for campo in ("chaveCompra", "eventoId"):
        valor = payload.get(campo)
        if isinstance(valor, str) and not valor.startswith(prefixo):
            return f"{campo} deve iniciar com '{prefixo}'."
    return None


def validate_payload_contrato(
    nome_schema: str,
    payload: object,
    dir_schemas: Path = DIR_SCHEMAS,
) -> str | None:
    registro, esquemas = load_registro_schemas(dir_schemas)
    esquema = esquemas.get(nome_schema)
    if esquema is None:
        return f"Schema não encontrado: {nome_schema}."
    validador = Draft202012Validator(
        esquema,
        registry=registro,
        format_checker=_build_format_checker(),
    )
    erros = sorted(validador.iter_errors(payload), key=lambda erro: list(erro.absolute_path))
    if erros:
        primeiro = erros[0]
        caminho = ".".join(str(parte) for parte in primeiro.absolute_path) or "raiz"
        return f"Contrato inválido ({nome_schema} em {caminho}): {primeiro.message}"
    if isinstance(payload, dict):
        return _validate_prefixos_chamado(payload)
    return None


def convert_oferta_catalogo(item: dict[str, Any]) -> OfertaCatalogo:
    codigo_peca_bruto = item.get("codigoPeca")
    atendimento_bruto = item.get("atendimentoEm")
    return OfertaCatalogo(
        oferta_id=str(item["ofertaId"]),
        fornecedor_id=str(item["fornecedorId"]),
        tipo=item["tipo"],
        descricao=str(item["descricao"]),
        preco_centavos=int(item["precoCentavos"]),
        prazo_horas=int(item["prazoHoras"]),
        valida_ate=str(item["validaAte"]),
        codigo_peca=str(codigo_peca_bruto) if isinstance(codigo_peca_bruto, str) else None,
        atendimento_em=str(atendimento_bruto) if isinstance(atendimento_bruto, str) else None,
    )


class ClienteVendedor(Protocol):
    def list_ofertas(self, codigo_peca: str | None = None) -> ResultadoOfertas: ...


class ClientePagamentos(Protocol):
    def create_compra(self, pedido: dict[str, str]) -> ResultadoOperacao: ...


class ClienteSensor(Protocol):
    def read_leitura(self, empresa_id: str, maquina_id: str) -> ResultadoOperacao: ...


class RegistradorHistorico(Protocol):
    def record_evento(self, evento: dict[str, Any]) -> ResultadoOperacao: ...
