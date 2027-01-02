import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRepositorioEquipe } from '../../src/equipe/create-repositorio-equipe.ts';
import type { ContaDaEquipe } from '../../src/tipos.ts';

const empresaId = 'emp-alimentos-ficticia';
const lia: ContaDaEquipe = { empresaId, usuarioId: 'usu-lia', nome: 'Lia', email: 'lia@exemplo.com', papel: 'comum' };
const contador = { TableName: 'contas', Key: { empresaId: `${empresaId}#administradores`, usuarioId: 'total' } };
const somar = { Update: { ...contador, UpdateExpression: 'ADD quantidade :mudanca', ExpressionAttributeValues: { ':mudanca': 1 } } };
const gravar = (Item: ContaDaEquipe) => ({
  Put: { TableName: 'contas', Item, ConditionExpression: 'attribute_not_exists(usuarioId)' },
});

const cancelar = (...codigos: string[]) =>
  Object.assign(new Error('cancelada'), {
    name: 'TransactionCanceledException',
    CancellationReasons: codigos.map((Code) => ({ Code })),
  });

function createRepositorio(erro?: Error) {
  const enviados: unknown[] = [];
  const send = async ({ input }: { input: { TransactItems: unknown[] } }) => {
    enviados.push(input.TransactItems);
    if (erro) throw erro;
  };
  return { enviados, equipe: createRepositorioEquipe({ send } as never, { tabela: 'contas', prazoMs: 1000 }) };
}

test('conta com administração entra no contador na mesma transação', async () => {
  const { equipe, enviados } = createRepositorio();
  const administradora: ContaDaEquipe = { ...lia, papel: 'administrador' };
  assert.equal(await equipe.createConta(lia), 'criada');
  assert.equal(await equipe.createConta(administradora), 'criada');
  assert.deepEqual(enviados, [[gravar(lia)], [gravar(administradora), somar]]);
});

test('o papel e o contador mudam juntos, e tirar administração exige sobrar uma', async () => {
  const { equipe, enviados } = createRepositorio();
  assert.equal(await equipe.changePapel({ empresaId, usuarioId: 'usu-lia', papel: 'administrador' }), 'mudou');
  assert.equal(await equipe.changePapel({ empresaId, usuarioId: 'usu-lia', papel: 'comum' }), 'mudou');
  const mudarPapel = (novo: string, anterior: string) => ({
    Update: {
      TableName: 'contas',
      Key: { empresaId, usuarioId: 'usu-lia' },
      UpdateExpression: 'SET papel = :novo',
      ConditionExpression: 'papel = :anterior',
      ExpressionAttributeValues: { ':novo': novo, ':anterior': anterior },
    },
  });
  const tirar = {
    Update: {
      ...contador,
      UpdateExpression: 'ADD quantidade :mudanca',
      ConditionExpression: 'quantidade >= :minimo',
      ExpressionAttributeValues: { ':mudanca': -1, ':minimo': 2 },
    },
  };
  assert.deepEqual(enviados, [
    [mudarPapel('administrador', 'comum'), somar],
    [mudarPapel('comum', 'administrador'), tirar],
  ]);
});

test('cada motivo de cancelamento vira a resposta certa', async () => {
  const mudanca = { empresaId, usuarioId: 'usu-lia', papel: 'comum' } as const;
  for (const [codigos, esperado] of [
    [['None', 'ConditionalCheckFailed'], 'ultimo_administrador'],
    [['ConditionalCheckFailed', 'None'], 'equipe_mudou'],
    [['ConditionalCheckFailed', 'ConditionalCheckFailed'], 'equipe_mudou'],
    [['None', 'TransactionConflict'], 'equipe_mudou'],
  ] as const) {
    assert.equal(await createRepositorio(cancelar(...codigos)).equipe.changePapel(mudanca), esperado);
  }
  assert.equal(await createRepositorio(cancelar('ConditionalCheckFailed')).equipe.createConta(lia), 'ja_existe');
  for (const erro of [cancelar('ThrottlingError', 'None'), new Error('fora do ar')]) {
    await assert.rejects(createRepositorio(erro).equipe.changePapel(mudanca), erro);
    await assert.rejects(createRepositorio(erro).equipe.createConta(lia), erro);
  }
});
