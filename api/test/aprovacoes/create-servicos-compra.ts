import type { Aprovacao, Dependencias } from '../../src/tipos.ts';
import { AGORA, createDependencias, type Chamada } from '../create-dependencias.ts';
import { readContrato } from '../load-contratos.ts';

export const pendente = readContrato('exemplos/aprovacao/valido-pendente.json') as Aprovacao & { ofertaId: string };
export const vencida = { ...pendente, estado: 'expirada' as const };
export const recusada = { ...pendente, estado: 'recusada' as const };
export const usada = { ...pendente, estado: 'usada' as const };

const confirmada = readContrato('exemplos/resultado-compra/valido-confirmada.json');
export const falhou = { ...confirmada, estado: 'recusada', motivo: 'vendedor_indisponivel' };
export const conferindo = readContrato('exemplos/resultado-compra/valido-confirmacao-perdida.json');

type Opcoes = { agora?: Date; compras?: unknown; retomada?: () => Promise<unknown>; agente?: () => Promise<unknown> };

export function createServicosCompra(iniciais: Aprovacao[], { agora = AGORA, compras, retomada, agente }: Opcoes = {}) {
  const aprovacoes = structuredClone(iniciais);
  const chamadas: Chamada[] = [];
  let resultado: unknown = compras;
  const find = (aprovacaoId: string) => {
    const aprovacao = aprovacoes.find((item) => item.aprovacaoId === aprovacaoId);
    if (!aprovacao) throw new Error('Aprovação inexistente.');
    return aprovacao;
  };
  const registrar = (operacao: string, pedido: unknown) => chamadas.push({ operacao, pedido });
  const base = createDependencias().dependencias;
  const mudancas: Partial<Dependencias> = {
    getAgora: () => agora,
    mandatos: {
      ...base.mandatos,
      listAprovacoes: async () => structuredClone({ aprovacoes }),
      async decideAprovacao(pedido) {
        registrar('decideAprovacao', pedido);
        const aprovacao = find(pedido.aprovacaoId);
        if (aprovacao.estado === 'pendente') {
          if (Date.parse(aprovacao.expiraEm) <= agora.getTime()) aprovacao.estado = 'expirada';
          else aprovacao.estado = pedido.decisao === 'aprovar' ? 'aprovada' : 'recusada';
          if (aprovacao.estado === 'recusada' && pedido.motivoRecusa) aprovacao.motivoRecusa = pedido.motivoRecusa;
        }
        return structuredClone(aprovacao);
      },
      async reopenAprovacao(pedido) {
        registrar('reopenAprovacao', pedido);
        const aprovacao = find(pedido.aprovacaoId);
        aprovacao.reabertaEm ??= agora.toISOString();
        return structuredClone(aprovacao);
      },
    },
    pagamentos: {
      ...base.pagamentos,
      listCompras: async () => ({ compras: resultado ? [{ resultado }] : [] }),
      async resumeCompra(pedido) {
        registrar('resumeCompra', pedido);
        resultado = retomada ? await retomada() : confirmada;
        return resultado;
      },
    },
    agente: {
      async continueChamado(pedido) {
        registrar('continueChamado', pedido);
        await agente?.();
      },
    },
  };
  return { ...createDependencias(mudancas), chamadas, aprovacoes };
}
