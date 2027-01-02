import { createAlerta } from './create-alerta.ts';
import { detectFalha } from './detect-falha.ts';
import type { EstadoMaquina, Identificadores, Leitura, ResultadoDeteccao } from './tipos.ts';

export function registerLeituras(estado: EstadoMaquina, leituras: Leitura[], identificadores: Identificadores): ResultadoDeteccao {
  if (estado.situacao === 'falha') return { estado, alertaNovo: null };
  const leitura = detectFalha(leituras);
  if (!leitura) return { estado, alertaNovo: null };
  const alerta = createAlerta(leitura, identificadores);
  return { estado: { situacao: 'falha', alerta, alertaEnviado: false }, alertaNovo: alerta };
}

export const normalizeMaquina = (): EstadoMaquina => ({ situacao: 'normal' });
