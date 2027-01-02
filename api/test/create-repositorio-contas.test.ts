import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GetCommand } from '@aws-sdk/lib-dynamodb';
import { createRepositorioContas } from '../src/create-repositorio-contas.ts';
import { CONTAS } from './create-dependencias.ts';

const identidade = { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-ana' };

function createRepositorio(Item: Record<string, unknown> | undefined) {
  const enviados: unknown[] = [];
  const cliente = {
    async send(comando: GetCommand) {
      enviados.push(comando.input);
      return { Item };
    },
  };
  return {
    enviados,
    repositorio: createRepositorioContas(cliente as never, { tabela: 'contas', prazoMs: 1000, writeRegistro: () => undefined }),
  };
}

test('busca a conta pela empresa e pela pessoa, com o papel mais recente', async () => {
  const { enviados, repositorio } = createRepositorio({ ...CONTAS[0], interno: 'não sai daqui' });
  assert.deepEqual(await repositorio.getConta(identidade), CONTAS[0]);
  assert.deepEqual(enviados, [{ TableName: 'contas', Key: identidade, ConsistentRead: true }]);
});

test('conta inexistente devolve nulo', async () => {
  assert.equal(await createRepositorio(undefined).repositorio.getConta(identidade), null);
});

test('papel desconhecido no banco não vira permissão', async () => {
  await assert.rejects(createRepositorio({ ...CONTAS[0], papel: 'diretor' }).repositorio.getConta(identidade));
});

for (const campo of ['nome', 'email']) {
  test(`conta gravada sem ${campo} é recusada, sem mostrar "undefined"`, async () => {
    await assert.rejects(createRepositorio({ ...CONTAS[0], [campo]: undefined }).repositorio.getConta(identidade));
  });
}

test('lista as contas só da empresa, em todas as páginas', async () => {
  const enviados: unknown[] = [];
  const paginas = [{ Items: [CONTAS[0]], LastEvaluatedKey: identidade }, { Items: [CONTAS[1]] }];
  const send = async ({ input }: { input: unknown }) => {
    enviados.push(input);
    return paginas.shift();
  };
  const repositorio = createRepositorioContas({ send } as never, { tabela: 'contas', prazoMs: 1000, writeRegistro: () => undefined });
  assert.deepEqual(await repositorio.listContas(identidade.empresaId), [CONTAS[0], CONTAS[1]]);
  const consulta = {
    TableName: 'contas',
    KeyConditionExpression: 'empresaId = :empresa',
    ExpressionAttributeValues: { ':empresa': identidade.empresaId },
    ConsistentRead: true,
  };
  assert.deepEqual(enviados, [consulta, { ...consulta, ExclusiveStartKey: identidade }]);
});

test('conta incompleta fica de fora da lista e é registrada, sem esconder as outras', async () => {
  const registros: unknown[] = [];
  const Items = [{ empresaId: identidade.empresaId, usuarioId: 'usu-incompleta', email: 'eu@exemplo.com' }, CONTAS[0]];
  const opcoes = { tabela: 'contas', prazoMs: 1000, writeRegistro: (registro: unknown) => void registros.push(registro) };
  const repositorio = createRepositorioContas({ send: async () => ({ Items }) } as never, opcoes);
  assert.deepEqual(await repositorio.listContas(identidade.empresaId), [CONTAS[0]]);
  assert.deepEqual(registros, [{ evento: 'conta_incompleta', empresaId: identidade.empresaId, usuarioId: 'usu-incompleta' }]);
});
