import { answerMensagem, toPedidoResposta } from './chat/answer-mensagem.ts';
import { createDependenciasChat } from './clientes/create-dependencias.ts';
import { readConfiguracaoChat } from './configuracao.ts';

const dependencias = createDependenciasChat(readConfiguracaoChat(process.env));

export const handler = (evento: unknown): Promise<void> => answerMensagem(toPedidoResposta(evento), dependencias);
