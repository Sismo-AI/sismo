import { callServico } from '../call-servico.ts';
import type { DependenciasChat, MensagemChat, MensagemGuardada, PedidoResposta } from '../tipos.ts';
import { isObjeto, isTexto } from '../validar.ts';
import { callConversa } from './call-conversa.ts';
import { ATRASO_MAXIMO_MS, isTextoAte, MAXIMO_RESPOSTA, PRAZO_AGENTE_MS, sortMensagens } from './mensagem.ts';

const MAXIMO_ANTERIORES = 10;

export function toPedidoResposta(evento: unknown): PedidoResposta {
  if (!isObjeto(evento)) throw new Error('O pedido de resposta está vazio.');
  const { empresaId, chamadoId, mensagemId, tentativaEm } = evento;
  if (!isTexto(empresaId) || !isTexto(chamadoId) || !isTexto(mensagemId) || !isTexto(tentativaEm)) {
    throw new Error('O pedido de resposta está incompleto.');
  }
  return { empresaId, chamadoId, mensagemId, tentativaEm };
}

function listAnteriores(mensagens: MensagemGuardada[], atual: MensagemGuardada): MensagemChat['anteriores'] {
  const ordenadas = sortMensagens(mensagens);
  return ordenadas
    .slice(
      0,
      ordenadas.findIndex(({ mensagemId }) => mensagemId === atual.mensagemId),
    )
    .flatMap(({ texto, resposta }) =>
      resposta
        ? [
            { autor: 'usuario' as const, texto },
            { autor: 'agente' as const, texto: resposta },
          ]
        : [],
    )
    .slice(-MAXIMO_ANTERIORES);
}

function toTextoResposta(resposta: unknown, mensagemId: string): string | null {
  if (!isObjeto(resposta) || resposta.mensagemId !== mensagemId) return null;
  return isTextoAte(resposta.texto, MAXIMO_RESPOSTA) ? resposta.texto : null;
}

export async function answerMensagem(pedido: PedidoResposta, dependencias: DependenciasChat): Promise<void> {
  const { conversa, agente, getAgora } = dependencias;
  const { tentativaEm, ...chave } = pedido;
  const mensagens = await callConversa('listar_mensagens', () => conversa.listMensagens(chave), dependencias);
  const mensagem = mensagens.find(({ mensagemId }) => mensagemId === chave.mensagemId);
  if (!mensagem || mensagem.estado !== 'processando' || mensagem.tentativaEm !== tentativaEm) return;
  if (getAgora().getTime() - Date.parse(tentativaEm) >= ATRASO_MAXIMO_MS) {
    await callConversa('marcar_falha', () => conversa.markFalhou(pedido), dependencias);
    return;
  }
  const { empresaId, chamadoId, mensagemId, maquinaId, usuarioId, texto } = mensagem;
  const dados = { mensagemId, empresaId, usuarioId, maquinaId, chamadoId, texto, anteriores: listAnteriores(mensagens, mensagem) };
  const resposta = await callServico(
    {
      servico: 'agente',
      operacao: 'responder_chat',
      chamar: () => agente.answerChat({ tipo: 'chat', dados }),
      toDados: (recebida) => toTextoResposta(recebida, mensagemId),
      prazoMs: PRAZO_AGENTE_MS,
    },
    dependencias,
  );
  if (resposta.estado !== 'disponivel') {
    await callConversa('marcar_falha', () => conversa.markFalhou(pedido), dependencias);
    return;
  }
  await callConversa('gravar_resposta', () => conversa.saveResposta(chave, resposta.dados), dependencias);
}
