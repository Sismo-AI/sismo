import type { Registro } from './tipos.ts';

export const getTipoErro = (erro: unknown): string => (erro instanceof Error ? erro.constructor.name : 'desconhecido');

export function writeRegistro(registro: Registro): void {
  console.log(JSON.stringify({ ...registro, servico: 'api' }));
}
