import { callServico, requireDados } from '../call-servico.ts';
import { listResumos, readEventos } from '../chamados/read-eventos.ts';
import { Recusa } from '../recusa.ts';
import type { ChaveMensagem, Conta, Dependencias, MensagemGuardada } from '../tipos.ts';
import { callConversa } from './call-conversa.ts';
import { getEstado, requirePergunta, sortMensagens, toMensagemDaTela, type MensagemDaTela } from './mensagem.ts';

const toChave = ({ empresaId, chamadoId, mensagemId }: ChaveMensagem): ChaveMensagem => ({ empresaId, chamadoId, mensagemId });

export async function readMensagens(chamadoId: string, { empresaId }: Conta, dependencias: Dependencias): Promise<MensagemDaTela[]> {
  const { conversa, getAgora } = dependencias;
  const mensagens = await callConversa('listar_mensagens', () => conversa.listMensagens({ empresaId, chamadoId }), dependencias);
  return sortMensagens(mensagens).map((mensagem) => toMensagemDaTela(mensagem, getAgora()));
}

async function requireMaquinaId(chamadoId: string, empresaId: string, dependencias: Dependencias): Promise<string> {
  const [chamado] = listResumos(requireDados(await readEventos({ empresaId, chamadoId }, dependencias)));
  if (!chamado) throw new Recusa('nao_encontrado');
  return chamado.maquinaId;
}

async function requireGuardada(chave: ChaveMensagem, dependencias: Dependencias): Promise<MensagemGuardada> {
  const guardada = await callConversa('ler_mensagem', () => dependencias.conversa.getMensagem(chave), dependencias);
  if (!guardada) throw new Recusa('servico_indisponivel');
  return guardada;
}

async function startResposta(mensagem: MensagemGuardada, dependencias: Dependencias): Promise<MensagemGuardada> {
  const { chat, conversa } = dependencias;
  const pedido = { ...toChave(mensagem), tentativaEm: mensagem.tentativaEm };
  const chamada = { servico: 'chat', operacao: 'pedir_resposta', chamar: () => chat.startResposta(pedido), toDados: () => true } as const;
  if ((await callServico(chamada, dependencias)).estado === 'disponivel') return mensagem;
  await callConversa('marcar_falha', () => conversa.markFalhou(pedido), dependencias);
  return { ...mensagem, estado: 'falhou' };
}

async function resendMensagem(nova: MensagemGuardada, dependencias: Dependencias): Promise<MensagemGuardada> {
  const guardada = await requireGuardada(toChave(nova), dependencias);
  if (guardada.texto !== nova.texto) throw new Recusa('mensagem_diferente');
  if (getEstado(guardada, dependencias.getAgora()) !== 'falhou') return guardada;
  const { tentativaEm } = nova;
  const isReiniciada = await callConversa(
    'reenviar_mensagem',
    () => dependencias.conversa.restartMensagem(guardada, tentativaEm),
    dependencias,
  );
  if (!isReiniciada) return requireGuardada(toChave(nova), dependencias);
  return startResposta({ ...guardada, estado: 'processando', tentativaEm }, dependencias);
}

export async function sendMensagem(
  chamadoId: string,
  corpo: unknown,
  { empresaId, usuarioId, nome }: Conta,
  dependencias: Dependencias,
): Promise<MensagemDaTela> {
  const pergunta = requirePergunta(corpo);
  const maquinaId = await requireMaquinaId(chamadoId, empresaId, dependencias);
  const agora = dependencias.getAgora().toISOString();
  const nova: MensagemGuardada = {
    ...pergunta,
    empresaId,
    chamadoId,
    maquinaId,
    usuarioId,
    autorNome: nome,
    criadaEm: agora,
    tentativaEm: agora,
    estado: 'processando',
  };
  const isNova = await callConversa('gravar_mensagem', () => dependencias.conversa.createMensagem(nova), dependencias);
  const mensagem = isNova ? await startResposta(nova, dependencias) : await resendMensagem(nova, dependencias);
  return toMensagemDaTela(mensagem, dependencias.getAgora());
}
