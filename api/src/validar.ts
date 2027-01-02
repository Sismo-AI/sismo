const MAXIMO_CENTAVOS = 100_000_000;

export const isObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

export const isTexto = (valor: unknown): valor is string => typeof valor === 'string' && valor !== '';

const FORMATO_INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export function isInstante(valor: unknown): valor is string {
  if (!isTexto(valor) || !FORMATO_INSTANTE.test(valor)) return false;
  const data = new Date(valor);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(valor.slice(0, 10));
}

export const isCentavos = (valor: unknown, minimo = 1): valor is number =>
  Number.isInteger(valor) && Number(valor) >= minimo && Number(valor) <= MAXIMO_CENTAVOS;
