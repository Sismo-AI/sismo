import assert from 'node:assert/strict';
import { test } from 'node:test';

test('a função do chat não sobe sem a tabela e recusa pedido incompleto', async () => {
  delete process.env.CONVERSAS_TABELA_NOME;
  await assert.rejects(import('../src/handler-chat.ts?sem-configuracao' as string), /CONVERSAS_TABELA_NOME/);
  Object.assign(process.env, { AWS_REGION: 'us-east-1', CONVERSAS_TABELA_NOME: 'conversas' });
  const { handler } = await import('../src/handler-chat.ts');
  await assert.rejects(async () => handler({ chamadoId: 'cha-0001' }), /incompleto/);
});
