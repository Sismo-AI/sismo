import type { Aprovacao, EstadoCompra } from '../tipos.ts';

export type SituacaoCompra = 'concluida' | 'conferindo' | 'nao_concluida' | 'indisponivel';
export type Acao = 'decidir' | 'concluir' | 'pedir_de_novo' | 'reabrir' | 'nenhuma';

export type Decisao = 'aprovar' | 'recusar';

export const isVencida = ({ expiraEm }: Pick<Aprovacao, 'expiraEm'>, agora: Date): boolean => Date.parse(expiraEm) <= agora.getTime();

export function getSituacaoCompra(estado: EstadoCompra | undefined): SituacaoCompra {
  if (estado === 'confirmada') return 'concluida';
  return estado === 'pendente' ? 'conferindo' : 'nao_concluida';
}

export const needsCompra = ({ estado, reabertaEm }: Aprovacao): boolean =>
  estado === 'aprovada' || estado === 'usada' || reabertaEm !== undefined;

export function getDecisaoRepetivel({ estado, reabertaEm }: Aprovacao, compra: SituacaoCompra | null): Decisao | null {
  if (estado === 'recusada') return reabertaEm ? null : 'recusar';
  return compra === 'concluida' || compra === 'conferindo' ? 'aprovar' : null;
}

export function getAcao(aprovacao: Aprovacao, compra: SituacaoCompra | null, agora: Date): Acao {
  const vencida = isVencida(aprovacao, agora);
  if (aprovacao.estado === 'pendente') return vencida ? 'pedir_de_novo' : 'decidir';
  if (aprovacao.estado === 'expirada') return 'pedir_de_novo';
  if (compra === 'concluida' || compra === 'conferindo' || compra === 'indisponivel') return 'nenhuma';
  if (aprovacao.estado === 'recusada') return 'reabrir';
  return vencida ? 'pedir_de_novo' : 'concluir';
}
