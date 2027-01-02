import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRepositorioConversa } from '../../src/chat/create-repositorio-conversa.ts';
import type { MensagemGuardada } from '../../src/tipos.ts';
import { maquina } from '../create-dependencias.ts';

const mensagem: MensagemGuardada = {
  ...maquina,
  chamadoId: 'cha-0001',
  mensagemId: 'msg-0001',
  usuarioId: 'usu-ana',
  autorNome: 'Ana',
  texto: 'Oi',
  criadaEm: '2026-12-29T12:10:00.000Z',
  tentativaEm: '2026-12-29T12:10:00.000Z',
  estado: 'processando',
};
const Key = { empresaId: maquina.empresaId, chave: 'cha-0001#msg-0001' };
const recusar = () => Promise.reject(Object.assign(new Error('condição'), { name: 'ConditionalCheckFailedException' }));

function createRepositorio(...respostas: (() => Promise<unknown>)[]) {
  const enviados: Record<string, unknown>[] = [];
  const send = ({ input }: { input: Record<string, unknown> }) => {
    enviados.push(input);
    return (respostas.shift() ?? (async () => ({})))();
  };
  return { enviados, conversa: createRepositorioConversa({ send } as never, { tabela: 'conversas', prazoMs: 1000 }) };
}

test('a conversa é lida inteira, só da empresa e do chamado pedidos', async () => {
  const { conversa, enviados } = createRepositorio(
    async () => ({ Items: [{ ...mensagem, ...Key }], LastEvaluatedKey: Key }),
    async () => ({ Items: [{ ...mensagem, mensagemId: 'msg-0002', estado: 'respondida', resposta: 'Olá' }] }),
  );
  const lidas = await conversa.listMensagens({ empresaId: maquina.empresaId, chamadoId: 'cha-0001' });
  assert.deepEqual(lidas, [mensagem, { ...mensagem, mensagemId: 'msg-0002', estado: 'respondida', resposta: 'Olá' }]);
  const consulta = {
    TableName: 'conversas',
    KeyConditionExpression: 'empresaId = :empresa AND begins_with(chave, :chamado)',
    ExpressionAttributeValues: { ':empresa': maquina.empresaId, ':chamado': 'cha-0001#' },
    ConsistentRead: true,
  };
  assert.deepEqual(enviados, [consulta, { ...consulta, ExclusiveStartKey: Key }]);
});

test('gravar não sobrescreve mensagem que já existe', async () => {
  const { conversa, enviados } = createRepositorio(async () => ({}), recusar);
  assert.deepEqual([await conversa.createMensagem(mensagem), await conversa.createMensagem(mensagem)], [true, false]);
  assert.deepEqual(enviados[0], {
    TableName: 'conversas',
    Item: { ...mensagem, ...Key },
    ConditionExpression: 'attribute_not_exists(chave)',
  });
});

test('reenviar, responder e marcar falha só valem se a mensagem ainda estiver como foi lida', async () => {
  const { conversa, enviados } = createRepositorio(recusar, recusar, recusar);
  const resultados = [
    await conversa.restartMensagem({ ...mensagem, estado: 'falhou' }, '2026-12-29T12:20:00.000Z'),
    await conversa.saveResposta(mensagem, 'Olá'),
    await conversa.markFalhou(mensagem),
  ];
  assert.deepEqual(resultados, [false, false, false]);
  const comum = { TableName: 'conversas', Key };
  assert.deepEqual(enviados, [
    {
      ...comum,
      UpdateExpression: 'SET estado = :processando, tentativaEm = :nova',
      ConditionExpression: 'estado = :estado AND tentativaEm = :anterior',
      ExpressionAttributeValues: {
        ':processando': 'processando',
        ':nova': '2026-12-29T12:20:00.000Z',
        ':estado': 'falhou',
        ':anterior': mensagem.tentativaEm,
      },
    },
    {
      ...comum,
      UpdateExpression: 'SET estado = :respondida, resposta = :resposta',
      ConditionExpression: 'attribute_exists(chave) AND estado <> :respondida',
      ExpressionAttributeValues: { ':respondida': 'respondida', ':resposta': 'Olá' },
    },
    {
      ...comum,
      UpdateExpression: 'SET estado = :falhou',
      ConditionExpression: 'estado = :processando AND tentativaEm = :tentativa',
      ExpressionAttributeValues: { ':falhou': 'falhou', ':processando': 'processando', ':tentativa': mensagem.tentativaEm },
    },
  ]);
});

test('falha da tabela e item incompleto não viram resposta normal', async () => {
  const foraDoAr = () => Promise.reject(new Error('fora do ar'));
  const { conversa } = createRepositorio(foraDoAr, async () => ({ Item: { ...mensagem, estado: 'respondida' } }));
  await assert.rejects(conversa.createMensagem(mensagem), /fora do ar/);
  await assert.rejects(conversa.getMensagem(mensagem), /incompleta/);
});
