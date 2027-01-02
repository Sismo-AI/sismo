import { LIMITE_NORMAL_MM_S, VIBRACAO_NORMAL_MM_S } from './configuracao.ts';
import type { Alerta, EstadoFalha, EtapaChamado } from './tipos.ts';

const formatVibracao = (valor: number): string => valor.toLocaleString('pt-BR');

function createEtapa(
  { chamadoId, empresaId, maquinaId }: Alerta,
  campos: Pick<EtapaChamado, 'etapa' | 'instante' | 'descricao'>,
): EtapaChamado {
  return { eventoId: `${chamadoId}:${campos.etapa}:1`, chamadoId, empresaId, maquinaId, origem: 'sensor', ...campos };
}

export function createEtapaAlerta(alerta: Alerta): EtapaChamado {
  const descricao = `A vibração chegou a ${formatVibracao(alerta.medida.valor)} mm/s. O limite normal é ${formatVibracao(LIMITE_NORMAL_MM_S)}.`;
  return createEtapa(alerta, { etapa: 'alerta', instante: alerta.detectadoEm, descricao });
}

export function createEtapaNormalizacao({ alerta, alertaEnviado }: EstadoFalha, instante: Date): EtapaChamado {
  const volta = `A vibração voltou a ${formatVibracao(VIBRACAO_NORMAL_MM_S)} mm/s.`;
  const descricao = alertaEnviado ? volta : `${volta} O envio do alerta ao agente não foi confirmado.`;
  return createEtapa(alerta, { etapa: 'normalizacao', instante: instante.toISOString(), descricao });
}
