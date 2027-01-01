import type { Leitura } from './tipos.ts';

const isObjeto = (valor: unknown): valor is Record<string, unknown> => typeof valor === 'object' && valor !== null;
const isInstante = (valor: unknown): valor is string =>
  typeof valor === 'string' && valor.endsWith('Z') && !Number.isNaN(Date.parse(valor));

export function toLeitura(resposta: unknown): Leitura | null {
  if (!isObjeto(resposta) || !isObjeto(resposta.medida)) return null;
  const { empresaId, maquinaId, medidoEm, normal } = resposta;
  const { grandeza, valor, limiteNormal } = resposta.medida;
  if (typeof empresaId !== 'string' || typeof maquinaId !== 'string' || !isInstante(medidoEm) || typeof normal !== 'boolean') return null;
  if (grandeza !== 'vibracao_rms_mm_s' || typeof valor !== 'number' || typeof limiteNormal !== 'number') return null;
  if (!Number.isFinite(valor) || valor < 0 || !Number.isFinite(limiteNormal) || limiteNormal <= 0) return null;
  return { empresaId, maquinaId, medidoEm, medida: { grandeza, valor, limiteNormal }, normal };
}
