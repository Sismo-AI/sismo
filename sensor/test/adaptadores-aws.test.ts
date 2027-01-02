import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import type { SQSClient } from '@aws-sdk/client-sqs';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createFilaAlertas } from '../src/create-fila-alertas.ts';
import { createRepositorioEstado } from '../src/create-repositorio-estado.ts';
import { PRAZO_ENVIO_MS } from '../src/configuracao.ts';
import { createAlerta } from '../src/create-alerta.ts';
import { simulateLeituraFalha } from '../src/simulate-leituras.ts';
import type { Registro } from '../src/tipos.ts';
import { maquina } from './create-dependencias.ts';

const instante = new Date('2026-12-31T12:00:00Z');
const reserva = { reservaId: 'reserva-1', instante };
const prazo = instante.getTime() + PRAZO_ENVIO_MS;
const alerta = createAlerta(simulateLeituraFalha(maquina, instante), {
  alertaId: 'ale-0001',
  chamadoId: 'cha-0001',
});
const falha = { situacao: 'falha', alerta, alertaEnviado: false };

function createCliente(responder: () => unknown) {
  const pedidos: Record<string, unknown>[] = [];
  const send = async (comando: { input: Record<string, unknown> }) => {
    pedidos.push(comando.input);
    return responder();
  };
  return { pedidos, cliente: { send } as unknown as DynamoDBDocumentClient & SQSClient };
}

function throwCondicional(): never {
  throw new ConditionalCheckFailedException({ message: 'condição recusada', $metadata: {} });
}

test('o estado é lido com consistência, e máquina sem registro está normal', async () => {
  const { cliente, pedidos } = createCliente(() => ({}));
  assert.deepEqual(await createRepositorioEstado(cliente, 'estado').getEstado(maquina), { situacao: 'normal' });
  assert.deepEqual(pedidos, [{ TableName: 'estado', Key: maquina, ConsistentRead: true }]);
});

test('a falha gravada volta como foi guardada', async () => {
  const { cliente } = createCliente(() => ({ Item: { ...maquina, ...falha } }));
  assert.deepEqual(await createRepositorioEstado(cliente, 'estado').getEstado(maquina), falha);
});

test('estado de falha sem alerta válido é erro, não máquina normal', async () => {
  for (const invalido of [undefined, {}, { ...alerta, chamadoId: '' }, { ...alerta, medida: undefined }]) {
    const { cliente } = createCliente(() => ({ Item: { ...maquina, ...falha, alerta: invalido } }));
    await assert.rejects(createRepositorioEstado(cliente, 'estado').getEstado(maquina), /sem um alerta válido/);
  }
});

test('cada gravação do estado leva os dados e a condição certos', async () => {
  const { cliente, pedidos } = createCliente(() => ({ Attributes: falha }));
  const repositorio = createRepositorioEstado(cliente, 'estado');
  assert.equal(await repositorio.openFalha(alerta, reserva), true);
  assert.equal(await repositorio.claimEnvio(alerta, reserva), true);
  await repositorio.releaseEnvio(alerta, reserva);
  assert.equal(await repositorio.confirmEnvio(alerta), true);
  assert.deepEqual(await repositorio.closeFalha(alerta), falha);
  const mesmoChamado = 'situacao = :falha AND alerta.chamadoId = :chamadoId';
  assert.deepEqual(pedidos, [
    {
      TableName: 'estado',
      Item: { ...maquina, ...falha, envioReservadoAte: prazo, envioReservadoPor: 'reserva-1' },
      ConditionExpression: 'attribute_not_exists(empresaId) OR situacao = :normal',
      ExpressionAttributeValues: { ':normal': 'normal' },
    },
    {
      TableName: 'estado',
      Key: maquina,
      UpdateExpression: 'SET envioReservadoAte = :prazo, envioReservadoPor = :reservaId',
      ConditionExpression: `${mesmoChamado} AND alertaEnviado = :enviado AND (envioReservadoAte <= :agora OR envioReservadoPor = :reservaId)`,
      ExpressionAttributeValues: {
        ':prazo': prazo,
        ':agora': instante.getTime(),
        ':reservaId': 'reserva-1',
        ':enviado': false,
        ':falha': 'falha',
        ':chamadoId': 'cha-0001',
      },
    },
    {
      TableName: 'estado',
      Key: maquina,
      UpdateExpression: 'SET envioReservadoAte = :livre',
      ConditionExpression: `${mesmoChamado} AND envioReservadoPor = :reservaId`,
      ExpressionAttributeValues: { ':livre': 0, ':reservaId': 'reserva-1', ':falha': 'falha', ':chamadoId': 'cha-0001' },
    },
    {
      TableName: 'estado',
      Key: maquina,
      UpdateExpression: 'SET alertaEnviado = :enviado',
      ConditionExpression: mesmoChamado,
      ExpressionAttributeValues: { ':enviado': true, ':falha': 'falha', ':chamadoId': 'cha-0001' },
    },
    {
      TableName: 'estado',
      Item: { ...maquina, situacao: 'normal' },
      ConditionExpression: mesmoChamado,
      ExpressionAttributeValues: { ':falha': 'falha', ':chamadoId': 'cha-0001' },
      ReturnValues: 'ALL_OLD',
    },
  ]);
});

test('condição recusada é um retorno, e outro erro do banco sobe', async () => {
  const recusado = createRepositorioEstado(createCliente(throwCondicional).cliente, 'estado');
  assert.equal(await recusado.openFalha(alerta, reserva), false);
  assert.equal(await recusado.claimEnvio(alerta, reserva), false);
  await recusado.releaseEnvio(alerta, reserva);
  assert.equal(await recusado.confirmEnvio(alerta), false);
  assert.equal(await recusado.closeFalha(alerta), null);
  const foraDoAr = createCliente(() => {
    throw new Error('banco fora do ar');
  });
  await assert.rejects(createRepositorioEstado(foraDoAr.cliente, 'estado').openFalha(alerta, reserva), /banco fora do ar/);
});

test('a fila recebe o alerta como JSON no endereço configurado', async () => {
  const { cliente, pedidos } = createCliente(() => ({}));
  assert.equal(await createFilaAlertas(cliente, 'https://fila.example', () => {}).sendAlerta(alerta), true);
  assert.deepEqual(pedidos, [{ QueueUrl: 'https://fila.example', MessageBody: JSON.stringify(alerta) }]);
});

test('erro da fila vira retorno e fica registrado', async () => {
  const registros: Registro[] = [];
  const { cliente } = createCliente(() => {
    throw new Error('fila fora do ar');
  });
  assert.equal(await createFilaAlertas(cliente, 'https://fila.example', (registro) => registros.push(registro)).sendAlerta(alerta), false);
  assert.deepEqual(registros, [{ evento: 'erro_da_fila', chamadoId: 'cha-0001', tipo: 'Error' }]);
});
