import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createValidador, listPasta, nomes, readJson } from './load-contratos.ts';

const isValido = createValidador();

test('todo formato tem exemplo válido e inválido', () => {
  assert.deepEqual(listPasta('exemplos/'), [...nomes].sort());
  for (const nome of nomes) {
    const arquivos = listPasta(`exemplos/${nome}/`);
    assert.ok(
      arquivos.some((arquivo) => arquivo.startsWith('valido-')),
      nome,
    );
    assert.ok(
      arquivos.some((arquivo) => arquivo.startsWith('invalido-')),
      nome,
    );
  }
});

for (const nome of nomes) {
  for (const arquivo of listPasta(`exemplos/${nome}/`)) {
    test(`${nome}: ${arquivo}`, () => {
      assert.equal(isValido(nome, readJson(`exemplos/${nome}/${arquivo}`)), arquivo.startsWith('valido-'));
    });
  }
}
