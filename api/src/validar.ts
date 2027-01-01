const MAXIMO_CENTAVOS = 100_000_000;

export const isObjeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);

export const isTexto = (valor: unknown): valor is string => typeof valor === 'string' && valor !== '';

export const isInstante = (valor: unknown): valor is string =>
  isTexto(valor) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(valor) && !Number.isNaN(Date.parse(valor));

export const isCentavos = (valor: unknown, minimo = 1): valor is number =>
  Number.isInteger(valor) && Number(valor) >= minimo && Number(valor) <= MAXIMO_CENTAVOS;
