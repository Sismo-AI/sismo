import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectFalha } from '../src/detect-falha.ts';
import { createLeitura } from '../src/simulate-leituras.ts';
import type { Leitura } from '../src/tipos.ts';

const maquina = { empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204' };
const inicio = Date.parse('2026-12-30T12:00:00Z');

const createSequencia = (pontos: [segundo: number, valor: number][]): Leitura[] =>
  pontos.map(([segundo, valor]) => createLeitura(maquina, valor, new Date(inicio + segundo * 1000)));

const casos: { nome: string; pontos: [number, number][]; falha: boolean }[] = [
  {
    nome: 'quatro leituras altas em 15 segundos',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
      [15, 7.8],
    ],
    falha: true,
  },
  {
    nome: 'mais de quatro leituras altas',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
      [15, 7.8],
      [20, 7.8],
    ],
    falha: true,
  },
  {
    nome: 'quatro altas depois de uma normal',
    pontos: [
      [0, 2.1],
      [5, 7.8],
      [10, 7.8],
      [15, 7.8],
      [20, 7.8],
    ],
    falha: true,
  },
  {
    nome: 'logo acima do limite',
    pontos: [
      [0, 4.51],
      [5, 4.51],
      [10, 4.51],
      [15, 4.51],
    ],
    falha: true,
  },
  {
    nome: 'exatamente no limite',
    pontos: [
      [0, 4.5],
      [5, 4.5],
      [10, 4.5],
      [15, 4.5],
    ],
    falha: false,
  },
  {
    nome: 'três leituras altas',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
    ],
    falha: false,
  },
  {
    nome: 'quatro leituras altas em menos de 15 segundos',
    pontos: [
      [0, 7.8],
      [4, 7.8],
      [9, 7.8],
      [14, 7.8],
    ],
    falha: false,
  },
  {
    nome: 'uma leitura normal no meio',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 2.1],
      [15, 7.8],
      [20, 7.8],
    ],
    falha: false,
  },
  {
    nome: 'sequência alta que já voltou ao normal',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
      [15, 7.8],
      [20, 2.1],
    ],
    falha: false,
  },
  {
    nome: 'intervalo maior que 5 segundos',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [11, 7.8],
      [16, 7.8],
    ],
    falha: false,
  },
  {
    nome: 'leitura repetida',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
      [10, 7.8],
    ],
    falha: false,
  },
  {
    nome: 'leitura repetida que não interrompe a sequência',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
      [10, 7.8],
      [15, 7.8],
    ],
    falha: true,
  },
  {
    nome: 'horário que volta no meio da sequência',
    pontos: [
      [0, 7.8],
      [5, 7.8],
      [10, 7.8],
      [5, 7.8],
      [10, 7.8],
      [15, 7.8],
    ],
    falha: false,
  },
  {
    nome: 'leituras fora de ordem',
    pontos: [
      [15, 7.8],
      [10, 7.8],
      [5, 7.8],
      [0, 7.8],
    ],
    falha: false,
  },
  { nome: 'nenhuma leitura', pontos: [], falha: false },
];

for (const { nome, pontos, falha } of casos) {
  test(`${nome}: ${falha ? 'há falha' : 'não há falha'}`, () => {
    const leituras = createSequencia(pontos);
    assert.equal(detectFalha(leituras), falha ? leituras.at(-1) : null);
  });
}

test('leituras de outra máquina ou de outra empresa não completam a sequência', () => {
  const leituras = createSequencia([
    [0, 7.8],
    [5, 7.8],
    [10, 7.8],
    [15, 7.8],
  ]);
  for (const outra of [{ maquinaId: 'maq-outra' }, { empresaId: 'emp-outra' }]) {
    assert.equal(detectFalha(leituras.map((leitura, indice) => (indice === 1 ? { ...leitura, ...outra } : leitura))), null);
  }
});

test('o valor medido decide, mesmo que a leitura diga que está normal', () => {
  const leituras = createSequencia([
    [0, 7.8],
    [5, 7.8],
    [10, 7.8],
    [15, 7.8],
  ]).map((leitura) => ({ ...leitura, normal: true }));
  assert.equal(detectFalha(leituras), leituras.at(-1));
});
