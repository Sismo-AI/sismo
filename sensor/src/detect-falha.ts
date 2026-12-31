import { isNormal, DURACAO_MINIMA_FALHA_MS, INTERVALO_LEITURAS_MS, LEITURAS_POR_ALERTA } from './configuracao.ts';
import type { Leitura } from './tipos.ts';

const getInstante = (leitura: Leitura): number => Date.parse(leitura.medidoEm);

const isMesmaMaquina = (a: Leitura, b: Leitura): boolean => a.empresaId === b.empresaId && a.maquinaId === b.maquinaId;

const isRepetida = (anterior: Leitura, atual: Leitura): boolean =>
  isMesmaMaquina(anterior, atual) && anterior.medidoEm === atual.medidoEm && anterior.medida.valor === atual.medida.valor;

function isContinuacao(anterior: Leitura, atual: Leitura): boolean {
  const intervalo = getInstante(atual) - getInstante(anterior);
  return isMesmaMaquina(anterior, atual) && intervalo > 0 && intervalo <= INTERVALO_LEITURAS_MS;
}

function listSequenciaAlta(leituras: Leitura[]): Leitura[] {
  let sequencia: Leitura[] = [];
  for (const leitura of leituras) {
    const anterior = sequencia.at(-1);
    if (anterior && isRepetida(anterior, leitura)) continue;
    if (isNormal(leitura.medida.valor)) sequencia = [];
    else if (anterior && isContinuacao(anterior, leitura)) sequencia.push(leitura);
    else sequencia = [leitura];
  }
  return sequencia;
}

export function detectFalha(leituras: Leitura[]): Leitura | null {
  const sequencia = listSequenciaAlta(leituras);
  const primeira = sequencia[0];
  const ultima = sequencia.at(-1);
  if (!primeira || !ultima || sequencia.length < LEITURAS_POR_ALERTA) return null;
  return getInstante(ultima) - getInstante(primeira) >= DURACAO_MINIMA_FALHA_MS ? ultima : null;
}
