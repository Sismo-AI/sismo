import {
  DURACAO_MINIMA_FALHA_MS,
  INTERVALO_LEITURAS_MS,
  INTERVALO_ULTIMA_HORA_MS,
  LEITURAS_POR_ALERTA,
  MAXIMO_LEITURAS,
  ULTIMA_HORA_MS,
} from './configuracao.ts';
import { simulateLeituraFalha, simulateLeituraNormal } from './simulate-leituras.ts';
import type { EstadoMaquina, Leitura, Maquina } from './tipos.ts';

type Periodo = { detectado: number; fim: number; anterior: number };

function listPeriodos(estado: EstadoMaquina): Periodo[] {
  const aberta = estado.situacao === 'falha' ? [{ detectado: Date.parse(estado.alerta.detectadoEm), fim: Infinity }] : [];
  const encerradas = estado.falhas.map(({ detectadoEm, fim }) => ({ detectado: Date.parse(detectadoEm), fim: Date.parse(fim) }));
  return [...encerradas, ...aberta].map((periodo, indice) => ({ ...periodo, anterior: encerradas[indice - 1]?.fim ?? -Infinity }));
}

const isDentro = (instante: number, { detectado, fim, anterior }: Periodo): boolean =>
  instante > anterior && instante >= detectado - DURACAO_MINIMA_FALHA_MS && instante < fim;

const listAberturas = ({ detectado }: Periodo): number[] =>
  Array.from({ length: LEITURAS_POR_ALERTA }, (_, indice) => detectado - indice * INTERVALO_LEITURAS_MS);

function listInstantes(periodos: Periodo[], agora: number): number[] {
  const ultimo = Math.floor(agora / INTERVALO_ULTIMA_HORA_MS) * INTERVALO_ULTIMA_HORA_MS;
  const regulares = Array.from({ length: ULTIMA_HORA_MS / INTERVALO_ULTIMA_HORA_MS }, (_, i) => ultimo - i * INTERVALO_ULTIMA_HORA_MS);
  const aberturas = periodos.flatMap((periodo) => listAberturas(periodo).filter((instante) => isDentro(instante, periodo)));
  const voltas = periodos.map(({ fim }) => fim);
  return [...new Set([...regulares, ...aberturas, ...voltas])]
    .filter((instante) => instante > agora - ULTIMA_HORA_MS && instante <= agora)
    .toSorted((a, b) => a - b);
}

export function selectLeituras(leituras: Leitura[]): Leitura[] {
  const sobra = leituras.length - MAXIMO_LEITURAS;
  if (sobra <= 0) return leituras;
  const normais = leituras.filter(({ normal }) => normal);
  if (normais.length >= sobra) {
    const retiradas = new Set(normais.slice(0, sobra));
    return leituras.filter((leitura) => !retiradas.has(leitura));
  }
  const altas = leituras.filter(({ normal }) => !normal);
  const maiores = altas.slice(1, -1).toSorted((a, b) => b.medida.valor - a.medida.valor);
  const mantidas = new Set([altas[0], altas.at(-1), ...maiores.slice(0, MAXIMO_LEITURAS - 2)]);
  return altas.filter((leitura) => mantidas.has(leitura));
}

export function listLeituras(maquina: Maquina, estado: EstadoMaquina, agora: Date): Leitura[] {
  const periodos = listPeriodos(estado);
  const leituras = listInstantes(periodos, agora.getTime()).map((instante) => {
    const simulateLeitura = periodos.some((periodo) => isDentro(instante, periodo)) ? simulateLeituraFalha : simulateLeituraNormal;
    return simulateLeitura(maquina, new Date(instante));
  });
  return selectLeituras(leituras);
}
