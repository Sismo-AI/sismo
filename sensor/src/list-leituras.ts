import {
  DURACAO_MINIMA_FALHA_MS,
  INTERVALO_LEITURAS_MS,
  INTERVALO_ULTIMA_HORA_MS,
  LEITURAS_POR_ALERTA,
  MAXIMO_LEITURAS,
  ULTIMA_HORA_MS,
} from './configuracao.ts';
import { simulateLeituraFalha, simulateLeituraNormal, simulateMedida } from './simulate-leituras.ts';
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
    .filter((instante) => instante > agora - ULTIMA_HORA_MS && instante < agora)
    .toSorted((a, b) => a - b);
}

export function selectLeituras(leituras: Leitura[]): Leitura[] {
  const sobra = leituras.length - MAXIMO_LEITURAS;
  if (sobra <= 0) return leituras;
  const anteriores = leituras.slice(0, -1);
  const ultima = leituras.slice(-1);
  const normais = anteriores.filter(({ normal }) => normal);
  if (normais.length >= sobra) {
    const retiradas = new Set(normais.slice(0, sobra));
    return leituras.filter((leitura) => !retiradas.has(leitura));
  }
  const [primeira, ...demais] = anteriores.filter(({ normal }) => !normal);
  const maiores = demais.toSorted((a, b) => b.medida.valor - a.medida.valor).slice(0, MAXIMO_LEITURAS - 2);
  const mantidas = new Set([primeira, ...maiores, ...ultima]);
  return leituras.filter((leitura) => mantidas.has(leitura));
}

export function listLeituras(maquina: Maquina, estado: EstadoMaquina, agora: Date): Leitura[] {
  const periodos = listPeriodos(estado);
  const isFalha = (instante: number): boolean => periodos.some((periodo) => isDentro(instante, periodo));
  const anteriores = listInstantes(periodos, agora.getTime()).map((instante) =>
    (isFalha(instante) ? simulateLeituraFalha : simulateLeituraNormal)(maquina, new Date(instante)),
  );
  return selectLeituras([...anteriores, simulateMedida(maquina, estado, agora)]);
}
