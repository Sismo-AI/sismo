import { callServico, requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Aprovacao, Conta, Dependencias } from '../tipos.ts';
import { isObjeto } from '../validar.ts';
import { getSituacaoCompra, type SituacaoCompra } from './get-acao.ts';
import { notifyAgente } from './notify-agente.ts';
import { requireAprovacao } from './read-aprovacoes.ts';
import { toAprovacao, toCompra } from './to-aprovacao.ts';

const MAXIMO_MOTIVO = 300;

export type Decisao = { decisao: 'aprovar' } | { decisao: 'recusar'; motivoRecusa?: string };
export type ResultadoDecisao = { estado: Aprovacao['estado']; compra: SituacaoCompra | null; agenteAvisado: boolean };

export function toDecisao(corpo: unknown): Decisao {
  if (!isObjeto(corpo)) throw new Recusa('pedido_invalido');
  if (corpo.decisao === 'aprovar') return { decisao: 'aprovar' };
  if (corpo.decisao !== 'recusar') throw new Recusa('pedido_invalido');
  if (corpo.motivoRecusa === undefined) return { decisao: 'recusar' };
  if (typeof corpo.motivoRecusa !== 'string') throw new Recusa('pedido_invalido');
  const motivoRecusa = corpo.motivoRecusa.trim();
  if (motivoRecusa.length > MAXIMO_MOTIVO) throw new Recusa('pedido_invalido');
  return motivoRecusa ? { decisao: 'recusar', motivoRecusa } : { decisao: 'recusar' };
}

export const toMesmaAprovacao =
  (esperada: Aprovacao) =>
  (resposta: unknown): Aprovacao | null => {
    const aprovacao = toAprovacao(resposta);
    return aprovacao?.aprovacaoId === esperada.aprovacaoId && aprovacao.empresaId === esperada.empresaId ? aprovacao : null;
  };

async function resumeCompra(aprovacao: Aprovacao, dependencias: Dependencias) {
  const { empresaId, aprovacaoId, chaveCompra } = aprovacao;
  const parte = await callServico(
    {
      servico: 'pagamentos',
      operacao: 'retomar_compra',
      chamar: () => dependencias.pagamentos.resumeCompra({ empresaId, aprovacaoId }),
      toDados: (resposta) => {
        const compra = toCompra(resposta);
        const semChave = compra?.estado === 'recusada' && compra.chaveCompra === null;
        return semChave || compra?.chaveCompra === chaveCompra ? compra : null;
      },
      prazoMs: dependencias.prazoCompraMs,
    },
    dependencias,
  );
  if (parte.estado === 'indisponivel') return { compra: 'indisponivel' as const, tentativa: String(dependencias.getAgora().getTime()) };
  const { estado, atualizadoEm } = parte.dados;
  return { compra: getSituacaoCompra(estado), tentativa: String(Date.parse(atualizadoEm)) };
}

export async function decideAprovacao(
  aprovacaoId: string,
  decisao: Decisao,
  conta: Conta,
  dependencias: Dependencias,
): Promise<ResultadoDecisao> {
  const { aprovacao, isUltima } = await requireAprovacao(aprovacaoId, conta, dependencias);
  if (!isUltima) throw new Recusa('aprovacao_substituida');
  const { empresaId, usuarioId } = conta;
  const decidida = await requireServico(
    {
      servico: 'mandatos',
      operacao: 'decidir_aprovacao',
      chamar: () => dependencias.mandatos.decideAprovacao({ empresaId, usuarioId, aprovacaoId, ...decisao }),
      toDados: toMesmaAprovacao(aprovacao),
    },
    dependencias,
  );
  const { estado } = decidida;
  dependencias.writeRegistro({ evento: 'aprovacao_decidida', aprovacaoId, decisao: decisao.decisao, estado, usuarioId });
  if (estado === 'pendente') throw new Recusa('servico_indisponivel');
  if (estado === 'expirada') throw new Recusa('aprovacao_vencida');
  if (decidida.reabertaEm) throw new Recusa('acao_indisponivel');
  if (estado === 'recusada') {
    if (decisao.decisao === 'aprovar') throw new Recusa('ja_recusada');
    return { estado, compra: null, agenteAvisado: await notifyAgente('aprovacao_recusada', '1', decidida, dependencias) };
  }
  if (decisao.decisao === 'recusar') throw new Recusa('ja_aprovada');
  const { compra, tentativa } = await resumeCompra(decidida, dependencias);
  return { estado, compra, agenteAvisado: await notifyAgente('compra_retomada', tentativa, decidida, dependencias) };
}
