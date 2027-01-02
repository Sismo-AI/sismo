import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAlerta } from '../src/create-alerta.ts';
import { listLeituras, selectLeituras } from '../src/list-leituras.ts';
import { createLeitura, simulateLeituraFalha } from '../src/simulate-leituras.ts';
import type { EstadoMaquina, FalhaEncerrada, Leitura } from '../src/tipos.ts';
import { endFalha } from '../src/update-maquina.ts';
import { maquina } from './create-dependencias.ts';
import { createValidador } from './load-contratos.ts';

const isValido = createValidador();
const agora = new Date('2026-12-31T12:00:10Z');
const toInstante = (hora: string) => `2026-12-31T${hora}.000Z`;
const normal = (...falhas: FalhaEncerrada[]): EstadoMaquina => ({ situacao: 'normal', falhas });

function createFalha(hora: string, ...falhas: FalhaEncerrada[]) {
  const alerta = createAlerta(simulateLeituraFalha(maquina, new Date(toInstante(hora))), { alertaId: 'ale-1', chamadoId: 'cha-1' });
  return { situacao: 'falha', alerta, alertaEnviado: true, falhas } as const satisfies EstadoMaquina;
}

const listHoras = (leituras: Leitura[]) => leituras.map(({ medidoEm }) => medidoEm.slice(11, 19));
const listAltas = (leituras: Leitura[]) => listHoras(leituras.filter((leitura) => !leitura.normal));

function readHora(estado: EstadoMaquina, instante = agora): Leitura[] {
  const leituras = listLeituras(maquina, estado, instante);
  assert.ok(isValido('lista-leituras', { leituras }));
  const horas = leituras.map(({ medidoEm }) => medidoEm);
  assert.deepEqual(horas, [...new Set(horas)].toSorted());
  return leituras;
}

test('uma hora sem falha tem 120 leituras normais, uma a cada 30 segundos e a de agora', () => {
  const leituras = readHora(normal());
  assert.equal(leituras.length, 120);
  assert.deepEqual([listHoras(leituras)[0], ...listHoras(leituras).slice(-2)], ['11:01:00', '12:00:00', '12:00:10']);
  assert.ok(leituras.every((leitura) => leitura.normal && leitura.medida.valor === 2.1));
});

test('consultar na virada dos 30 segundos não passa de uma hora nem de 120 itens', () => {
  const leituras = readHora(normal(), new Date(toInstante('12:00:00')));
  assert.equal(leituras.length, 120);
  assert.equal(listHoras(leituras)[0], '11:00:30');
});

test('a falha aberta aparece desde a primeira das quatro leituras até agora', () => {
  const leituras = readHora(createFalha('11:59:07'));
  assert.deepEqual(listAltas(leituras), ['11:58:52', '11:58:57', '11:59:00', '11:59:02', '11:59:07', '11:59:30', '12:00:00', '12:00:10']);
  assert.equal(leituras.length, 120);
});

test('a falha encerrada volta ao normal no instante do clique', () => {
  const leituras = readHora(normal({ detectadoEm: toInstante('11:50:05'), fim: toInstante('11:50:40') }));
  assert.deepEqual(listAltas(leituras), ['11:49:50', '11:49:55', '11:50:00', '11:50:05', '11:50:30']);
  assert.equal(leituras.find(({ medidoEm }) => medidoEm === toInstante('11:50:40'))?.normal, true);
});

test('uma falha logo depois de outra não invade o período normal nem a falha anterior', () => {
  const anterior = { detectadoEm: toInstante('11:50:05'), fim: toInstante('11:50:40') };
  const leituras = readHora(createFalha('11:50:48', anterior), new Date(toInstante('11:50:50')));
  assert.deepEqual(listAltas(leituras), ['11:49:50', '11:49:55', '11:50:00', '11:50:05', '11:50:30', '11:50:43', '11:50:48', '11:50:50']);
});

test('uma falha aberta há mais de uma hora mostra só leituras altas', () => {
  const leituras = readHora(createFalha('10:00:00'));
  assert.equal(leituras.length, 120);
  assert.equal(listAltas(leituras).length, 120);
});

test('uma falha que terminou há mais de uma hora não aparece', () => {
  assert.deepEqual(listAltas(readHora(normal({ detectadoEm: toInstante('10:50:00'), fim: toInstante('11:00:10') }))), []);
});

test('depois de uma falha longa, a lista termina normal assim que a máquina volta', () => {
  const leituras = readHora(normal({ detectadoEm: toInstante('10:00:00'), fim: toInstante('12:00:05') }));
  assert.equal(leituras.length, 120);
  assert.deepEqual([leituras.at(-1)?.medidoEm, leituras.at(-1)?.normal], ['2026-12-31T12:00:10.000Z', true]);
});

test('a última leitura mostra a falha aberta, mesmo com relógios um pouco diferentes', () => {
  const anterior = { detectadoEm: toInstante('11:50:05'), fim: toInstante('12:00:06') };
  for (const detectado of ['12:00:05', '12:00:06', '12:00:11']) {
    const ultima = readHora(createFalha(detectado, anterior)).at(-1);
    assert.deepEqual([ultima?.medidoEm, ultima?.normal], ['2026-12-31T12:00:10.000Z', false], detectado);
  }
});

test('acima de 120 itens saem primeiro as leituras normais mais antigas', () => {
  const falhas = Array.from({ length: 30 }, (_, i) => {
    const minuto = String(20 + i).padStart(2, '0');
    return { detectadoEm: toInstante(`11:${minuto}:20`), fim: toInstante(`11:${minuto}:25`) };
  });
  const leituras = readHora(normal(...falhas));
  assert.equal(leituras.length, 120);
  assert.equal(listAltas(leituras).length, 119);
  assert.equal(leituras.at(-1)?.normal, true);
});

test('só com leituras altas em excesso, ficam a primeira, a última e as de maior valor', () => {
  const altas = Array.from({ length: 125 }, (_, i) =>
    createLeitura(maquina, i > 0 && i < 7 ? 5 : 7.8, new Date(agora.getTime() + i * 1000)),
  );
  const primeira = createLeitura(maquina, 4.6, new Date(agora.getTime() - 1000));
  const ultima = createLeitura(maquina, 4.7, new Date(agora.getTime() + 200_000));
  const leituras = selectLeituras([primeira, ...altas, ultima]);
  assert.equal(leituras.length, 120);
  assert.deepEqual([leituras[0], leituras.at(-1)], [primeira, ultima]);
  assert.ok(leituras.slice(1, -1).every(({ medida }) => medida.valor === 7.8));
});

test('encerrar uma falha guarda quando ela começou e terminou, e esquece as que saíram da última hora', () => {
  const velha = { detectadoEm: toInstante('10:50:00'), fim: toInstante('11:00:10') };
  const recente = { detectadoEm: toInstante('10:55:00'), fim: toInstante('11:00:11') };
  assert.deepEqual(endFalha(createFalha('11:59:00', velha, recente), agora), [
    recente,
    { detectadoEm: toInstante('11:59:00'), fim: '2026-12-31T12:00:10.000Z' },
  ]);
  const muitas = Array.from({ length: 200 }, () => recente);
  const guardadas = endFalha(createFalha('11:59:00', ...muitas), agora);
  assert.equal(guardadas.length, 120);
  assert.equal(guardadas.at(-1)?.detectadoEm, toInstante('11:59:00'));
});
