import { Recusa } from '../recusa.ts';
import type { MensagemGuardada } from '../tipos.ts';
import { isObjeto, isTexto } from '../validar.ts';

export const PRAZO_AGENTE_MS = 90_000;
export const ESPERA_MAXIMA_MS = 120_000;
export const ATRASO_MAXIMO_MS = ESPERA_MAXIMA_MS - PRAZO_AGENTE_MS;
export const MAXIMO_PERGUNTA = 500;
export const MAXIMO_RESPOSTA = 2_000;

const FORMATO_ID = /^msg-[a-z0-9-]{1,60}$/;

export type MensagemDaTela = Pick<MensagemGuardada, 'mensagemId' | 'autorNome' | 'texto' | 'criadaEm' | 'estado' | 'resposta'>;

export const isTextoAte = (valor: unknown, maximo: number): valor is string =>
  isTexto(valor) && valor.trim() !== '' && valor.length <= maximo;

export function requirePergunta(corpo: unknown): Pick<MensagemGuardada, 'mensagemId' | 'texto'> {
  if (!isObjeto(corpo) || Object.keys(corpo).length !== 2) throw new Recusa('pedido_invalido');
  const { mensagemId, texto } = corpo;
  if (!isTexto(mensagemId) || !FORMATO_ID.test(mensagemId) || !isTextoAte(texto, MAXIMO_PERGUNTA)) throw new Recusa('pedido_invalido');
  return { mensagemId, texto };
}

export function getEstado({ estado, tentativaEm }: MensagemGuardada, agora: Date): MensagemGuardada['estado'] {
  const isVencida = agora.getTime() - Date.parse(tentativaEm) >= ESPERA_MAXIMA_MS;
  return estado === 'processando' && isVencida ? 'falhou' : estado;
}

export const sortMensagens = (mensagens: MensagemGuardada[]): MensagemGuardada[] =>
  mensagens.toSorted((a, b) => Date.parse(a.criadaEm) - Date.parse(b.criadaEm) || a.mensagemId.localeCompare(b.mensagemId));

export function toMensagemDaTela(mensagem: MensagemGuardada, agora: Date): MensagemDaTela {
  const { mensagemId, autorNome, texto, criadaEm, resposta } = mensagem;
  return { mensagemId, autorNome, texto, criadaEm, estado: getEstado(mensagem, agora), ...(resposta ? { resposta } : {}) };
}
