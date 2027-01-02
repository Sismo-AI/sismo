import { Recusa } from '../recusa.ts';
import type { PapelDaEquipe } from '../tipos.ts';
import { isObjeto, isTexto } from '../validar.ts';

export type PedidoConta = { nome: string; email: string; papel: PapelDaEquipe };

const PAPEIS: PapelDaEquipe[] = ['administrador', 'comum'];
const NOME = /^[^\p{C}<>]{1,80}$/u;
const EMAIL = /^[^\s@<>,;:"()[\]\\]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const TAMANHO_MAXIMO_EMAIL = 254;

export function toPapel(corpo: unknown): PapelDaEquipe {
  const papel = PAPEIS.find((item) => isObjeto(corpo) && item === corpo.papel);
  if (!papel) throw new Recusa('pedido_invalido');
  return papel;
}

export function toPedidoConta(corpo: unknown): PedidoConta {
  const papel = toPapel(corpo);
  if (!isObjeto(corpo) || !isTexto(corpo.nome) || !isTexto(corpo.email)) throw new Recusa('pedido_invalido');
  const nome = corpo.nome.trim();
  const email = corpo.email.trim().toLowerCase();
  if (!NOME.test(nome)) throw new Recusa('pedido_invalido');
  if (email.length > TAMANHO_MAXIMO_EMAIL || !EMAIL.test(email)) throw new Recusa('email_invalido');
  return { nome, email, papel };
}
