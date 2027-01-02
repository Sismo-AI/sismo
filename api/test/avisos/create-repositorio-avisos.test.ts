import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRepositorioAvisos } from '../../src/avisos/create-repositorio-avisos.ts';

const marca = {
  empresaId: 'emp-alimentos-ficticia',
  usuarioId: 'usu-ana',
  momento: 'problema_encontrado',
  avisoId: 'cha-0001:alerta:1',
  prazoEm: '2026-12-29T12:10:20.000Z',
};
const AGORA = '2026-12-29T12:10:00.000Z';
const Key = { empresaId: marca.empresaId, chave: 'usu-ana#problema_encontrado#cha-0001:alerta:1' };
const comum = { TableName: 'avisos', Key };
const recusar = () => Promise.reject(Object.assign(new Error('condição'), { name: 'ConditionalCheckFailedException' }));

function createRepositorio(...respostas: (() => Promise<unknown>)[]) {
  const enviados: unknown[] = [];
  const send = ({ input }: { input: unknown }) => {
    enviados.push(input);
    return (respostas.shift() ?? (async () => ({})))();
  };
  return { enviados, avisos: createRepositorioAvisos({ send } as never, { tabela: 'avisos', prazoMs: 1000 }) };
}

test('reserva o envio só se ele for novo, tiver falhado ou tiver parado no meio', async () => {
  const { avisos, enviados } = createRepositorio();
  assert.equal(await avisos.claimEnvio(marca, AGORA), 'reservado');
  assert.deepEqual(enviados, [
    {
      TableName: 'avisos',
      Item: { ...Key, estado: 'enviando', prazoEm: marca.prazoEm },
      ConditionExpression: 'attribute_not_exists(chave) OR estado = :falhou OR (estado = :enviando AND prazoEm <= :agora)',
      ExpressionAttributeValues: { ':falhou': 'falhou', ':enviando': 'enviando', ':agora': AGORA },
    },
  ]);
});

test('diferencia o que já foi enviado do que outro processo está enviando', async () => {
  for (const [estado, esperado] of [
    ['enviado', 'enviado'],
    ['enviando', 'em_andamento'],
  ]) {
    const { avisos, enviados } = createRepositorio(recusar, async () => ({ Item: { estado } }));
    assert.equal(await avisos.claimEnvio(marca, AGORA), esperado);
    assert.deepEqual(enviados[1], { ...comum, ConsistentRead: true });
  }
  const { avisos } = createRepositorio(() => Promise.reject(new Error('fora do ar')));
  await assert.rejects(avisos.claimEnvio(marca, AGORA), /fora do ar/);
});

test('marca o resultado, e uma falha antiga não apaga um envio novo', async () => {
  const { avisos, enviados } = createRepositorio();
  await avisos.markEnviado(marca);
  await avisos.markFalhou(marca);
  assert.deepEqual(enviados, [
    { ...comum, UpdateExpression: 'SET estado = :enviado', ExpressionAttributeValues: { ':enviado': 'enviado' } },
    {
      ...comum,
      UpdateExpression: 'SET estado = :falhou',
      ConditionExpression: 'estado = :enviando AND prazoEm = :prazo',
      ExpressionAttributeValues: { ':falhou': 'falhou', ':enviando': 'enviando', ':prazo': marca.prazoEm },
    },
  ]);
});
