import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createValidador, listPasta, readJson } from './load-contratos.ts';

const isValido = createValidador();
const readValidos = (nome: string) =>
  listPasta(`exemplos/${nome}/`)
    .filter((arquivo) => arquivo.startsWith('valido-'))
    .map((arquivo) => readJson(`exemplos/${nome}/${arquivo}`));

test('o agente não consegue enviar valor, destinatário nem chave de compra', () => {
  const pedido = readJson('exemplos/pedido-compra/valido-peca.json');
  for (const campo of ['valorCentavos', 'precoCentavos', 'valorUsdcAtomico', 'destinatario', 'payTo', 'chaveCompra', 'autorizacaoId']) {
    assert.equal(isValido('pedido-compra', { ...pedido, [campo]: 1 }), false, campo);
  }
});

test('na escala da demonstração, 1 centavo vale 1 unidade mínima de USDC', () => {
  for (const resultado of readValidos('resultado-compra')) {
    if (resultado.valorUsdcAtomico === undefined) continue;
    assert.equal(resultado.valorUsdcAtomico, String(resultado.valorCentavos));
  }
});

test('a chave de compra pertence ao chamado', () => {
  for (const resultado of readValidos('resultado-compra')) {
    if (resultado.chaveCompra === undefined) continue;
    assert.ok(String(resultado.chaveCompra).startsWith(`${String(resultado.chamadoId)}:`));
  }
});

test('a jornada completa cabe na autorização da demonstração', () => {
  const autorizacao = readJson('exemplos/pedido-autorizacao/valido-demonstracao.json');
  const precos = readValidos('oferta').map((oferta) => Number(oferta.precoCentavos));
  assert.ok(precos.every((preco) => preco <= Number(autorizacao.limitePorCompraCentavos)));
  assert.ok(precos.reduce((soma, preco) => soma + preco, 0) <= Number(autorizacao.orcamentoTotalCentavos));
});

test('dinheiro com casas decimais, negativo ou zero é recusado', () => {
  const oferta = readJson('exemplos/oferta/valido-peca.json');
  for (const precoCentavos of [2800.5, -1, 0, '280000']) {
    assert.equal(isValido('oferta', { ...oferta, precoCentavos }), false, String(precoCentavos));
  }
});
