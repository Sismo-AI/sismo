import type { Acao } from '../aprovacoes/get-acao.ts';
import type { Aprovacao, EtapaChamado, EventoChamado } from '../tipos.ts';
import type { CompraDetalhada } from './to-compra.ts';

export type SituacaoChamado =
  | 'resolvido'
  | 'esperando_aprovacao'
  | 'precisa_de_uma_pessoa'
  | 'aprovacao_vencida'
  | 'conferindo_pagamento'
  | 'reparo_agendado'
  | 'em_andamento';

export type AprovacaoComAcao = Pick<Aprovacao, 'chaveCompra' | 'reabertaEm'> & { acao: Acao };

type Fatos = { eventos: EventoChamado[]; compras: CompraDetalhada[]; aprovacoes: AprovacaoComAcao[] };

const ETAPAS_QUE_CONTINUAM: EtapaChamado[] = ['decisao', 'aprovacao', 'reserva', 'pagamento', 'confirmacao', 'entrega'];

export const isResolvido = (eventos: EventoChamado[]): boolean => eventos.some(({ etapa }) => etapa === 'normalizacao');

function needsPessoa({ eventos, compras, aprovacoes }: Fatos): boolean {
  if (aprovacoes.some(({ acao, reabertaEm }) => acao === 'concluir' || (acao === 'reabrir' && !reabertaEm))) return true;
  const pedido = eventos.findLast(({ etapa }) => etapa === 'precisa_de_uma_pessoa');
  if (!pedido) return false;
  const isDepois = (instante: string) => Date.parse(instante) > Date.parse(pedido.instante);
  const continuou = eventos.some(({ etapa, instante }) => ETAPAS_QUE_CONTINUAM.includes(etapa) && isDepois(instante));
  return !continuou && !compras.some(({ estado, atualizadoEm }) => estado === 'confirmada' && isDepois(atualizadoEm));
}

export function getSituacaoChamado(fatos: Fatos): SituacaoChamado {
  const { eventos, compras, aprovacoes } = fatos;
  if (isResolvido(eventos)) return 'resolvido';
  if (aprovacoes.some(({ acao }) => acao === 'decidir')) return 'esperando_aprovacao';
  if (needsPessoa(fatos)) return 'precisa_de_uma_pessoa';
  if (aprovacoes.some(({ acao }) => acao === 'pedir_de_novo')) return 'aprovacao_vencida';
  if (compras.some(({ estado }) => estado === 'pendente')) return 'conferindo_pagamento';
  if (compras.some(({ tipo, estado }) => tipo === 'tecnico' && estado === 'confirmada')) return 'reparo_agendado';
  return 'em_andamento';
}
