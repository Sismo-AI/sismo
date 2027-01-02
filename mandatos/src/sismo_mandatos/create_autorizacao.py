from datetime import datetime
from uuid import uuid4

from sismo_mandatos.instante import format_instante, is_vencida
from sismo_mandatos.mandato_ap2 import CartorioAp2
from sismo_mandatos.repositorio import Repositorio
from sismo_mandatos.tipos import Autorizacao, PedidoAutorizacao, Recusa, RegistroAutorizacao


def create_autorizacao(
    pedido: PedidoAutorizacao, cartorio: CartorioAp2, repositorio: Repositorio, agora: datetime
) -> Autorizacao | Recusa:
    if pedido.orcamento_total_centavos < pedido.limite_por_compra_centavos:
        return Recusa("orcamento_menor_que_limite")
    if is_vencida(pedido.valida_ate, agora):
        return Recusa("validade_passada")
    autorizacao = Autorizacao(
        autorizacao_id=f"aut-{uuid4()}",
        empresa_id=pedido.empresa_id,
        usuario_id=pedido.usuario_id,
        maquina_id=pedido.maquina_id,
        limite_por_compra_centavos=pedido.limite_por_compra_centavos,
        orcamento_total_centavos=pedido.orcamento_total_centavos,
        fornecedores=pedido.fornecedores,
        valida_ate=pedido.valida_ate,
        estado="ativa",
        criada_em=format_instante(agora),
    )
    repositorio.replace_autorizacao(RegistroAutorizacao(autorizacao, cartorio.create_aberto(autorizacao)))
    return autorizacao
