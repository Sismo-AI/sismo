from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

from sismo_mandatos.instante import parse_instante


def _validate_instante(texto: str) -> str:
    parse_instante(texto)
    return texto


def _validate_sem_repeticao(fornecedores: list["Fornecedor"]) -> list["Fornecedor"]:
    if len(set(fornecedores)) != len(fornecedores):
        raise ValueError("Fornecedor repetido.")
    return fornecedores


def _create_padrao(prefixo: str) -> Any:
    return Field(pattern=rf"^{prefixo}-[a-z0-9-]{{1,60}}$")


EmpresaId = Annotated[str, _create_padrao("emp")]
MaquinaId = Annotated[str, _create_padrao("maq")]
FornecedorId = Annotated[str, _create_padrao("forn")]
OfertaId = Annotated[str, _create_padrao("ofe")]
AprovacaoId = Annotated[str, _create_padrao("apr")]
AutorizacaoId = Annotated[str, _create_padrao("aut")]
UsuarioId = Annotated[str, Field(min_length=1, max_length=128)]
ChaveCompra = Annotated[str, Field(pattern=r"^cha-[a-z0-9-]{1,60}:(diagnostico|peca|tecnico)$")]
Descricao = Annotated[str, Field(min_length=1, max_length=300)]
Centavos = Annotated[int, Field(ge=1, le=100_000_000)]
CentavosOuZero = Annotated[int, Field(ge=0, le=100_000_000)]
Instante = Annotated[str, AfterValidator(_validate_instante)]

MotivoAprovacao = Literal["acima_do_limite_por_compra", "orcamento_excedido"]
MotivoNegada = Literal[
    "fornecedor_nao_autorizado",
    "autorizacao_expirada",
    "autorizacao_revogada",
    "autorizacao_inexistente",
    "aprovacao_invalida",
]
MotivoRecusa = Literal["pedido_invalido", "orcamento_menor_que_limite", "validade_passada"]


class Entrada(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", frozen=True, strict=True)


class Saida(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        extra="forbid",
        frozen=True,
        strict=True,
        validate_by_name=True,
        validate_by_alias=True,
    )


class Fornecedor(Entrada):
    fornecedor_id: FornecedorId
    nome: Annotated[str, Field(min_length=1, max_length=80)]


Fornecedores = Annotated[list[Fornecedor], Field(min_length=1, max_length=20), AfterValidator(_validate_sem_repeticao)]


class PedidoAutorizacao(Entrada):
    empresa_id: EmpresaId
    usuario_id: UsuarioId
    maquina_id: MaquinaId
    limite_por_compra_centavos: Centavos
    orcamento_total_centavos: Centavos
    fornecedores: Fornecedores
    valida_ate: Instante


class ConsultaMaquina(Entrada):
    empresa_id: EmpresaId
    maquina_id: MaquinaId


class PedidoVerificacao(Entrada):
    empresa_id: EmpresaId
    maquina_id: MaquinaId
    chave_compra: ChaveCompra
    fornecedor_id: FornecedorId
    oferta_id: OfertaId
    descricao: Descricao
    valor_centavos: Centavos
    gasto_centavos: CentavosOuZero
    aprovacao_id: AprovacaoId | None = None
    aprovacao_gasta: AprovacaoId | None = None

    @model_validator(mode="before")
    @classmethod
    def validate_aprovacoes(cls, dados: Any) -> Any:
        if isinstance(dados, dict):
            citadas = [campo for campo in ("aprovacaoId", "aprovacaoGasta") if campo in dados]
            if len(citadas) > 1 or any(dados[campo] is None for campo in citadas):
                raise ValueError("Aprovação citada fora do formato.")
        return dados


class Autorizacao(Saida):
    autorizacao_id: AutorizacaoId
    empresa_id: EmpresaId
    usuario_id: UsuarioId
    maquina_id: MaquinaId
    limite_por_compra_centavos: Centavos
    orcamento_total_centavos: Centavos
    fornecedores: Fornecedores
    valida_ate: Instante
    estado: Literal["ativa", "revogada", "expirada"]
    criada_em: Instante
    revogada_em: Instante | None = None


class AutorizacaoDaMaquina(Saida):
    autorizacao: Autorizacao | None


class Aprovacao(Saida):
    aprovacao_id: AprovacaoId
    empresa_id: EmpresaId
    maquina_id: MaquinaId
    chave_compra: ChaveCompra
    fornecedor_id: FornecedorId
    oferta_id: OfertaId
    descricao: Descricao
    valor_centavos: Centavos
    motivo: MotivoAprovacao
    criada_em: Instante
    expira_em: Instante
    estado: Literal["pendente"]


class Autorizada(Saida):
    decisao: Literal["autorizada"] = "autorizada"
    motivo: Literal["dentro_do_limite"] = "dentro_do_limite"
    autorizacao_id: AutorizacaoId
    orcamento_total_centavos: Centavos
    mandato_fechado: Annotated[str, Field(min_length=1, repr=False)]


class PrecisaAprovacao(Saida):
    decisao: Literal["precisa_aprovacao"] = "precisa_aprovacao"
    motivo: MotivoAprovacao
    autorizacao_id: AutorizacaoId
    aprovacao_id: AprovacaoId
    expira_em: Instante


class Negada(Saida):
    decisao: Literal["negada"] = "negada"
    motivo: MotivoNegada
    autorizacao_id: AutorizacaoId | None = None


Decisao = Autorizada | PrecisaAprovacao | Negada


@dataclass(frozen=True)
class Recusa:
    motivo: MotivoRecusa


@dataclass(frozen=True)
class RegistroAutorizacao:
    autorizacao: Autorizacao
    mandato: str = field(repr=False)


@dataclass(frozen=True)
class RegistroAprovacao:
    aprovacao: Aprovacao
    autorizacao_id: str


Relogio = Callable[[], datetime]
