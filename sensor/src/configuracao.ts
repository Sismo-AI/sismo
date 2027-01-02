export const LIMITE_NORMAL_MM_S = 4.5;
export const VIBRACAO_NORMAL_MM_S = 2.1;
export const VIBRACAO_FALHA_MM_S = 7.8;
export const LEITURAS_POR_ALERTA = 4;
export const INTERVALO_LEITURAS_MS = 5_000;
export const DURACAO_MINIMA_FALHA_MS = 15_000;

export const PRAZO_ENVIO_MS = 30_000;
export const ESPERAS_DISPUTA_MS = [50, 100, 200];

export const ULTIMA_HORA_MS = 3_600_000;
export const INTERVALO_ULTIMA_HORA_MS = 30_000;
export const MAXIMO_LEITURAS = 120;

export const isNormal = (valor: number): boolean => valor <= LIMITE_NORMAL_MM_S;

export const MAQUINAS = [{ empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204' }];

export function readVariavel(nome: string): string {
  const valor = process.env[nome]?.trim();
  if (!valor) throw new Error(`Configure a variável de ambiente ${nome}.`);
  return valor;
}
