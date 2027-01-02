import { toEvento } from '../chamados/to-evento.ts';
import type { Conta } from '../tipos.ts';
import { isObjeto } from '../validar.ts';

export type Momento = 'problema_encontrado' | 'compra_esperando_aprovacao' | 'precisa_de_uma_pessoa' | 'resolvido';

export type Aviso = {
  momento: Momento;
  avisoId: string;
  empresaId: string;
  maquinaId: string;
  chamadoId: string;
  instante: string;
  valorCentavos?: number;
};

const FORMATO_APROVACAO = /^apr-[a-z0-9-]{1,60}$/;

function getMomento({ etapa, estado }: { etapa: string; estado?: string }): Momento | null {
  if (etapa === 'alerta') return 'problema_encontrado';
  if (etapa === 'aprovacao' && estado === 'pendente') return 'compra_esperando_aprovacao';
  if (etapa === 'precisa_de_uma_pessoa') return 'precisa_de_uma_pessoa';
  return etapa === 'normalizacao' ? 'resolvido' : null;
}

export function toAviso(gravado: unknown): Aviso | null {
  const evento = toEvento(gravado);
  if (!evento || !isObjeto(gravado)) throw new Error('A etapa gravada no histórico está fora do formato.');
  const momento = getMomento(evento);
  if (!momento) return null;
  const { eventoId, empresaId, maquinaId, chamadoId, instante, valorCentavos } = evento;
  const aviso = { momento, empresaId, maquinaId, chamadoId, instante };
  if (momento !== 'compra_esperando_aprovacao') return { ...aviso, avisoId: eventoId };
  const { aprovacaoId } = gravado;
  if (typeof aprovacaoId !== 'string' || !FORMATO_APROVACAO.test(aprovacaoId) || valorCentavos === undefined) {
    throw new Error('A etapa de aprovação veio sem o pedido ou sem o valor.');
  }
  return { ...aviso, avisoId: aprovacaoId, valorCentavos };
}

export const selectContas = ({ momento, empresaId }: Aviso, contas: Conta[]): Conta[] =>
  contas.filter((conta) => conta.empresaId === empresaId && (momento !== 'compra_esperando_aprovacao' || conta.papel === 'administrador'));
