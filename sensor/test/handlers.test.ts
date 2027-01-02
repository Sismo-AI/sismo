import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeRegistro } from '../src/write-registro.ts';

test('o registro não deixa trocar o serviço nem a marca de dados simulados', (contexto) => {
  const log = contexto.mock.method(console, 'log', () => {});
  writeRegistro({ evento: 'teste', servico: 'outro', dadosSimulados: false });
  assert.deepEqual(JSON.parse(log.mock.calls[0]?.arguments[0]), { evento: 'teste', servico: 'sensor', dadosSimulados: true });
});

test('os handlers exigem configuração e recusam pedido inválido, com registro de dados simulados', async (contexto) => {
  process.env.ESTADO_TABELA_NOME = ' ';
  await assert.rejects(import('../src/handler-comando.ts?sem-configuracao' as string), /ESTADO_TABELA_NOME/);
  Object.assign(process.env, { ESTADO_TABELA_NOME: 'estado', ALERTAS_FILA_URL: 'https://fila.example', AWS_REGION: 'us-east-1' });
  const { handler: handleLeitura } = await import('../src/handler-leitura.ts');
  const { handler: handleUltimaHora } = await import('../src/handler-ultima-hora.ts');
  await assert.rejects(import('../src/handler-comando.ts?sem-historico' as string), /HISTORICO_TABELA_NOME/);
  process.env.HISTORICO_TABELA_NOME = 'historico';
  const { handler: handleComando } = await import('../src/handler-comando.ts');
  const log = contexto.mock.method(console, 'log', () => {});
  assert.deepEqual(await handleComando({}), { erro: 'pedido_invalido' });
  assert.deepEqual(await handleLeitura({}), { erro: 'pedido_invalido' });
  assert.deepEqual(await handleUltimaHora({}), { erro: 'pedido_invalido' });
  for (const chamada of log.mock.calls) assert.equal(JSON.parse(chamada.arguments[0]).dadosSimulados, true);
  assert.equal(log.mock.callCount(), 3);
});
