import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTipoErro, writeRegistro } from '../src/write-registro.ts';

test('o registro sai em uma linha JSON e sempre identifica a api', (contexto) => {
  const saida = contexto.mock.method(console, 'log', () => {});
  writeRegistro({ evento: 'teste', servico: 'outro' });
  assert.deepEqual(JSON.parse(saida.mock.calls[0]?.arguments[0]), { evento: 'teste', servico: 'api' });
});

test('do erro, só o tipo vai para o registro', () => {
  assert.equal(getTipoErro(new TypeError('detalhe interno')), 'TypeError');
  assert.equal(getTipoErro('texto solto'), 'desconhecido');
});
