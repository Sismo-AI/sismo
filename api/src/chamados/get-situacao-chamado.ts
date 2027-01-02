import type { Acao } from '../aprovacoes/get-acao.ts';
import type { Aprovacao, EtapaChamado, EventoChamado } from '../tipos.ts';
import type { CompraDetalhada } from './to-compra.ts';

export type SituacaoChamado =
  | 'resolvido'
  | 'esperando_aprovacao'
  | 'falta_concluir'
  | 'precisa_de_uma_pessoa'
  | 'aprovacao_vencida'
  | 'conferindo_pagamento'
  | 'reparo_agendado'
  | 'em_andamento';

export type AprovacaoComAcao = Pick<Aprovacao, 'chaveCompra' | 'reabertaEm'> & { acao: Acao };

type Fatos = { eventos: EventoChamado[]; compras: CompraDetalhada[]; aprovacoes: AprovacaoComAcao[] };

const ETAPAS_QUE_CONTINUAM: EtapaChamado[] = ['decisao', 'verificacao', 'aprovacao', 'reserva', 'pagamento', 'confirmacao', 'entrega'];
const ESTADOS_SEM_AVANCO = ['recusada', 'liberada', 'expirada'];

export const isResolvido = (eventos: EventoChamado[]): boolean => eventos.some(({ etapa }) => etapa === 'normalizacao');

const isAvanco = ({ etapa, estado }: EventoChamado): boolean =>
  ETAPAS_QUE_CONTINUAM.includes(etapa) && !ESTADOS_SEM_AVANCO.includes(estado ?? '');

const isParada = ({ etapa, estado }: EventoChamado): boolean => etapa === 'precisa_de_uma_pessoa' || estado === 'recusada';

const getUltimo = (instantes: string[]): number => Math.max(...instantes.map((instante) => Date.parse(instante)));

function isParado({ eventos, compras, aprovacoes }: Fatos): boolean {
  const paradas = [
    ...eventos.filter(isParada).map(({ instante }) => instante),
    ...compras.filter(({ estado }) => estado === 'recusada').map(({ atualizadoEm }) => atualizadoEm),
  ];
  const avancos = [
    ...eventos.filter(isAvanco).map(({ instante }) => instante),
    ...compras.filter(({ estado }) => estado === 'confirmada').map(({ atualizadoEm }) => atualizadoEm),
    ...aprovacoes.flatMap(({ reabertaEm }) => reabertaEm ?? []),
  ];
  return paradas.length > 0 && getUltimo(avancos) <= getUltimo(paradas);
}

export function getSituacaoChamado(fatos: Fatos): SituacaoChamado {
  const { eventos, compras, aprovacoes } = fatos;
  if (isResolvido(eventos)) return 'resolvido';
  if (aprovacoes.some(({ acao }) => acao === 'decidir')) return 'esperando_aprovacao';
  if (aprovacoes.some(({ acao, reabertaEm }) => acao === 'reabrir' && !reabertaEm)) return 'precisa_de_uma_pessoa';
  if (aprovacoes.some(({ acao }) => acao === 'concluir')) return 'falta_concluir';
  if (aprovacoes.some(({ acao }) => acao === 'pedir_de_novo')) return 'aprovacao_vencida';
  if (isParado(fatos)) return 'precisa_de_uma_pessoa';
  if (compras.some(({ estado }) => estado === 'pendente')) return 'conferindo_pagamento';
  if (compras.some(({ tipo, estado }) => tipo === 'tecnico' && estado === 'confirmada')) return 'reparo_agendado';
  return 'em_andamento';
}
