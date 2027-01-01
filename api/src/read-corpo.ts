import type { Context } from 'hono';
import { Recusa } from './recusa.ts';

const TAMANHO_MAXIMO = 10_000;

export async function readCorpo(contexto: Context): Promise<unknown> {
  const texto = await contexto.req.text();
  if (texto.length > TAMANHO_MAXIMO) throw new Recusa('pedido_invalido');
  try {
    return JSON.parse(texto);
  } catch {
    throw new Recusa('pedido_invalido');
  }
}
