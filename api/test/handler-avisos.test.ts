import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAQUINAS, ORIGEM } from './create-dependencias.ts';

test('a função dos avisos não sobe sem configuração e aceita um lote vazio', async () => {
  await assert.rejects(import('../src/handler-avisos.ts?sem-configuracao' as string), /AVISOS_TABELA_NOME, AVISOS_REMETENTE/);
  Object.assign(process.env, {
    AWS_REGION: 'us-east-1',
    CONTAS_TABELA_NOME: 'contas',
    AVISOS_TABELA_NOME: 'avisos',
    AVISOS_REMETENTE: 'sismo@exemplo.com',
    TELA_ORIGEM: ORIGEM,
    MAQUINAS: JSON.stringify(MAQUINAS),
  });
  const { handler } = await import('../src/handler-avisos.ts');
  assert.deepEqual(await handler({ Records: [] }), { batchItemFailures: [] });
});
