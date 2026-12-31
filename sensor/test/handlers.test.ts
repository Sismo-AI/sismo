import assert from 'node:assert/strict';
import { test } from 'node:test';

test('os handlers exigem configuração e recusam pedido inválido, com registro de dados simulados', async (contexto) => {
  await assert.rejects(import('../src/handler-comando.ts?sem-configuracao' as string), /ESTADO_TABELA_NOME/);
  Object.assign(process.env, { ESTADO_TABELA_NOME: 'estado', ALERTAS_FILA_URL: 'https://fila.example', AWS_REGION: 'us-east-1' });
  const { handler: handleComando } = await import('../src/handler-comando.ts');
  const { handler: handleLeitura } = await import('../src/handler-leitura.ts');
  const log = contexto.mock.method(console, 'log', () => {});
  assert.deepEqual(await handleComando({}), { erro: 'pedido_invalido' });
  assert.deepEqual(await handleLeitura({}), { erro: 'pedido_invalido' });
  for (const chamada of log.mock.calls) assert.equal(JSON.parse(chamada.arguments[0]).dadosSimulados, true);
  assert.equal(log.mock.callCount(), 2);
});
