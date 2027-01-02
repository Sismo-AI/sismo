from datetime import datetime, timedelta
from uuid import uuid4

from sismo_mandatos.instante import format_instante, is_vencida
from sismo_mandatos.mandato_ap2 import CartorioAp2, MandatoInvalido, Termos
from sismo_mandatos.repositorio import Repositorio
from sismo_mandatos.tipos import (
    Aprovacao,
    Autorizada,
    Decisao,
    MotivoAprovacao,
    Negada,
    PedidoVerificacao,
    PrecisaAprovacao,
    RegistroAprovacao,
    Relogio,
)

PRAZO_APROVACAO = timedelta(minutes=30)


def verify_compra(
    pedido: PedidoVerificacao, cartorio: CartorioAp2, repositorio: Repositorio, get_agora: Relogio
) -> Decisao:
    agora = get_agora()
    registro = repositorio.get_ultima_autorizacao(pedido.empresa_id, pedido.maquina_id)
    if registro is None:
        return Negada(motivo="autorizacao_inexistente")
    autorizacao_id = registro.autorizacao.autorizacao_id
    if registro.autorizacao.estado == "revogada":
        return Negada(motivo="autorizacao_revogada", autorizacao_id=autorizacao_id)
    if is_vencida(registro.autorizacao.valida_ate, agora):
        return Negada(motivo="autorizacao_expirada", autorizacao_id=autorizacao_id)
    termos = cartorio.read_aberto(registro, agora)
    if agora.timestamp() >= termos.vencimento:
        return Negada(motivo="autorizacao_expirada", autorizacao_id=autorizacao_id)
    fornecedor = termos.find_fornecedor(pedido.fornecedor_id)
    if fornecedor is None:
        return Negada(motivo="fornecedor_nao_autorizado", autorizacao_id=autorizacao_id)
    if pedido.aprovacao_id or pedido.aprovacao_gasta:
        return Negada(motivo="aprovacao_invalida", autorizacao_id=autorizacao_id)
    pendente = repositorio.find_aprovacao_pendente(registro, pedido.chave_compra, agora)
    if pendente:
        return _to_precisa_aprovacao(pendente)
    motivo = _get_motivo_aprovacao(pedido, termos)
    if motivo:
        criada = repositorio.create_aprovacao(_create_registro(pedido, autorizacao_id, motivo, agora), agora)
        if criada is None:
            return Negada(motivo="autorizacao_revogada", autorizacao_id=autorizacao_id)
        return _to_precisa_aprovacao(criada)
    try:
        mandato_fechado = cartorio.close_compra(registro, pedido, fornecedor, agora)
    except MandatoInvalido:
        if get_agora().timestamp() < termos.vencimento:
            raise
        return Negada(motivo="autorizacao_expirada", autorizacao_id=autorizacao_id)
    if get_agora().timestamp() >= termos.vencimento:
        return Negada(motivo="autorizacao_expirada", autorizacao_id=autorizacao_id)
    if repositorio.get_ultima_autorizacao(pedido.empresa_id, pedido.maquina_id) != registro:
        return Negada(motivo="autorizacao_revogada", autorizacao_id=autorizacao_id)
    return Autorizada(
        autorizacao_id=autorizacao_id,
        orcamento_total_centavos=termos.orcamento_total_centavos,
        mandato_fechado=mandato_fechado,
    )


def _get_motivo_aprovacao(pedido: PedidoVerificacao, termos: Termos) -> MotivoAprovacao | None:
    if pedido.valor_centavos > termos.limite_por_compra_centavos:
        return "acima_do_limite_por_compra"
    if pedido.gasto_centavos + pedido.valor_centavos > termos.orcamento_total_centavos:
        return "orcamento_excedido"
    return None


def _create_registro(
    pedido: PedidoVerificacao, autorizacao_id: str, motivo: MotivoAprovacao, agora: datetime
) -> RegistroAprovacao:
    aprovacao = Aprovacao(
        aprovacao_id=f"apr-{uuid4()}",
        empresa_id=pedido.empresa_id,
        maquina_id=pedido.maquina_id,
        chave_compra=pedido.chave_compra,
        fornecedor_id=pedido.fornecedor_id,
        oferta_id=pedido.oferta_id,
        descricao=pedido.descricao,
        valor_centavos=pedido.valor_centavos,
        motivo=motivo,
        criada_em=format_instante(agora),
        expira_em=format_instante(agora + PRAZO_APROVACAO),
        estado="pendente",
    )
    return RegistroAprovacao(aprovacao, autorizacao_id)


def _to_precisa_aprovacao(registro: RegistroAprovacao) -> PrecisaAprovacao:
    aprovacao = registro.aprovacao
    return PrecisaAprovacao(
        motivo=aprovacao.motivo,
        autorizacao_id=registro.autorizacao_id,
        aprovacao_id=aprovacao.aprovacao_id,
        expira_em=aprovacao.expira_em,
    )
