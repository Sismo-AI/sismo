import type { Registro } from './tipos.ts';

export const getTipoErro = (erro: unknown): string => (erro instanceof Error ? erro.name : 'desconhecido');

export function writeRegistro(registro: Registro): void {
  console.log(JSON.stringify({ ...registro, servico: 'sensor', dadosSimulados: true }));
}
