import { MAXIMO_LEITURAS, ULTIMA_HORA_MS } from './configuracao.ts';
import { createAlerta } from './create-alerta.ts';
import { detectFalha } from './detect-falha.ts';
import type { EstadoFalha, EstadoMaquina, FalhaEncerrada, Identificadores, Leitura, ResultadoDeteccao } from './tipos.ts';

export function registerLeituras(estado: EstadoMaquina, leituras: Leitura[], identificadores: Identificadores): ResultadoDeteccao {
  if (estado.situacao === 'falha') return { estado, alertaNovo: null };
  const leitura = detectFalha(leituras);
  if (!leitura) return { estado, alertaNovo: null };
  const alerta = createAlerta(leitura, identificadores);
  return { estado: { situacao: 'falha', alerta, alertaEnviado: false, falhas: estado.falhas }, alertaNovo: alerta };
}

export function endFalha({ alerta, falhas }: EstadoFalha, instante: Date): FalhaEncerrada[] {
  const inicioDaHora = instante.getTime() - ULTIMA_HORA_MS;
  const recentes = falhas.filter(({ fim }) => Date.parse(fim) > inicioDaHora);
  return [...recentes, { detectadoEm: alerta.detectadoEm, fim: instante.toISOString() }].slice(-MAXIMO_LEITURAS);
}
