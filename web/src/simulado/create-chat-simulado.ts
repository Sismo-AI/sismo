import type { ClienteApi, Conta, MensagemChat, Resposta } from '../tipos.ts';

const ESPERA_MS = 2_000;
const RESPOSTA = 'Escolhi o frete comum porque a peça chega antes da falha prevista. Qualquer compra segue os limites da máquina.';

type Opcoes = { getConta: () => Promise<Resposta<Conta>>; isForaDoAr: () => boolean };
type Guardada = MensagemChat & { tentativas: number; enviadaEm: number };

const toMensagem = ({ tentativas, enviadaEm, ...mensagem }: Guardada): MensagemChat => {
  if (Date.now() - enviadaEm < ESPERA_MS) return mensagem;
  if (tentativas === 1 && /falha/i.test(mensagem.texto)) return { ...mensagem, estado: 'falhou' };
  return { ...mensagem, estado: 'respondida', resposta: RESPOSTA };
};

export function createChatSimulado({ getConta, isForaDoAr }: Opcoes): Pick<ClienteApi, 'listMensagens' | 'sendMensagem'> {
  const conversas = new Map<string, Map<string, Guardada>>();
  const getConversa = (chamadoId: string) => conversas.get(chamadoId) ?? new Map<string, Guardada>();
  return {
    async listMensagens(chamadoId) {
      if (isForaDoAr()) return { erro: 'indisponivel' };
      return { dados: { mensagens: [...getConversa(chamadoId).values()].map(toMensagem) } };
    },
    async sendMensagem(chamadoId, { mensagemId, texto }) {
      const conta = await getConta();
      if (isForaDoAr() || 'erro' in conta) return { erro: 'indisponivel' };
      const conversa = getConversa(chamadoId);
      const anterior = conversa.get(mensagemId);
      if (anterior && toMensagem(anterior).estado !== 'falhou') return { dados: { mensagem: toMensagem(anterior) } };
      const nova: Guardada = {
        mensagemId,
        texto,
        autorNome: anterior?.autorNome ?? conta.dados.nome,
        criadaEm: anterior?.criadaEm ?? new Date().toISOString(),
        estado: 'processando',
        tentativas: (anterior?.tentativas ?? 0) + 1,
        enviadaEm: Date.now(),
      };
      conversas.set(chamadoId, conversa.set(mensagemId, nova));
      return { dados: { mensagem: toMensagem(nova) } };
    },
  };
}
