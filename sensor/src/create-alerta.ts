import type { Alerta, Identificadores, Leitura } from './tipos.ts';

export function createAlerta({ empresaId, maquinaId, medidoEm, medida }: Leitura, { alertaId, chamadoId }: Identificadores): Alerta {
  return { alertaId, chamadoId, empresaId, maquinaId, detectadoEm: medidoEm, medida };
}
