import {
  isNormal,
  INTERVALO_LEITURAS_MS,
  LEITURAS_POR_ALERTA,
  LIMITE_NORMAL_MM_S,
  VIBRACAO_FALHA_MM_S,
  VIBRACAO_NORMAL_MM_S,
} from './configuracao.ts';
import type { EstadoMaquina, Leitura, Maquina } from './tipos.ts';

export function createLeitura({ empresaId, maquinaId }: Maquina, valor: number, instante: Date): Leitura {
  return {
    empresaId,
    maquinaId,
    medidoEm: instante.toISOString(),
    medida: { grandeza: 'vibracao_rms_mm_s', valor, limiteNormal: LIMITE_NORMAL_MM_S },
    normal: isNormal(valor),
  };
}

export const simulateLeituraNormal = (maquina: Maquina, instante: Date): Leitura => createLeitura(maquina, VIBRACAO_NORMAL_MM_S, instante);

export const simulateLeituraFalha = (maquina: Maquina, instante: Date): Leitura => createLeitura(maquina, VIBRACAO_FALHA_MM_S, instante);

export const simulateMedida = (maquina: Maquina, { situacao }: EstadoMaquina, instante: Date): Leitura =>
  (situacao === 'falha' ? simulateLeituraFalha : simulateLeituraNormal)(maquina, instante);

export function simulateFalha(maquina: Maquina, instante: Date): Leitura[] {
  return Array.from({ length: LEITURAS_POR_ALERTA }, (_, indice) => {
    const atraso = (LEITURAS_POR_ALERTA - 1 - indice) * INTERVALO_LEITURAS_MS;
    return simulateLeituraFalha(maquina, new Date(instante.getTime() - atraso));
  });
}
