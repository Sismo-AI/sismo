import type { ChaveMensagem, MensagemGuardada, RepositorioConversa } from '../../src/tipos.ts';

const toId = ({ empresaId, chamadoId, mensagemId }: ChaveMensagem) => [empresaId, chamadoId, mensagemId].join('#');

export function createConversaNaMemoria(iniciais: MensagemGuardada[] = []): RepositorioConversa {
  const mensagens = new Map(iniciais.map((mensagem) => [toId(mensagem), mensagem]));
  const change = (chave: ChaveMensagem, isPermitida: (atual: MensagemGuardada) => boolean, mudancas: Partial<MensagemGuardada>) => {
    const atual = mensagens.get(toId(chave));
    if (!atual || !isPermitida(atual)) return false;
    mensagens.set(toId(chave), { ...atual, ...mudancas });
    return true;
  };
  return {
    listMensagens: async ({ empresaId, chamadoId }) =>
      [...mensagens.values()].filter((mensagem) => mensagem.empresaId === empresaId && mensagem.chamadoId === chamadoId),
    getMensagem: async (chave) => mensagens.get(toId(chave)) ?? null,
    createMensagem: async (mensagem) => {
      if (mensagens.has(toId(mensagem))) return false;
      mensagens.set(toId(mensagem), mensagem);
      return true;
    },
    restartMensagem: async (anterior, tentativaEm) =>
      change(anterior, ({ estado, tentativaEm: atual }) => estado === anterior.estado && atual === anterior.tentativaEm, {
        estado: 'processando',
        tentativaEm,
      }),
    saveResposta: async (chave, resposta) => change(chave, ({ estado }) => estado !== 'respondida', { estado: 'respondida', resposta }),
    markFalhou: async ({ tentativaEm, ...chave }) =>
      change(chave, (atual) => atual.estado === 'processando' && atual.tentativaEm === tentativaEm, { estado: 'falhou' }),
  };
}
