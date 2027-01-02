import type { Dependencias } from '../tipos.ts';

export class ServicoNaoLigado extends Error {}

export const rejectNaoLigado = (): Promise<never> => Promise.reject(new ServicoNaoLigado('Este serviço ainda não foi ligado à api.'));

export const SERVICOS_NAO_LIGADOS: Pick<Dependencias, 'historico' | 'mandatos' | 'pagamentos' | 'agente' | 'vendedor'> = {
  historico: { listEventos: rejectNaoLigado },
  mandatos: {
    readAutorizacao: rejectNaoLigado,
    createAutorizacao: rejectNaoLigado,
    listAprovacoes: rejectNaoLigado,
    decideAprovacao: rejectNaoLigado,
    reopenAprovacao: rejectNaoLigado,
  },
  pagamentos: {
    readSaldo: rejectNaoLigado,
    listFornecedores: rejectNaoLigado,
    listCompras: rejectNaoLigado,
    resumeCompra: rejectNaoLigado,
  },
  agente: { continueChamado: rejectNaoLigado },
  vendedor: { changeCenario: rejectNaoLigado },
};
