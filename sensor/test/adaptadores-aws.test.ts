import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  TransactionCanceledException,
  TransactionConflictException,
} from '@aws-sdk/client-dynamodb';
import type { SQSClient } from '@aws-sdk/client-sqs';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createFilaAlertas } from '../src/create-fila-alertas.ts';
import { createLeitorEstado, createRepositorioEstado } from '../src/create-repositorio-estado.ts';
import { PRAZO_ENVIO_MS } from '../src/configuracao.ts';
import { createAlerta } from '../src/create-alerta.ts';
import { createEtapaAlerta, createEtapaNormalizacao } from '../src/create-etapa.ts';
import { simulateLeituraFalha } from '../src/simulate-leituras.ts';
import type { EstadoFalha, Registro } from '../src/tipos.ts';
import { maquina } from './create-dependencias.ts';

const instante = new Date('2026-12-31T12:00:00Z');
const reserva = { reservaId: 'reserva-1', instante };
const prazo = instante.getTime() + PRAZO_ENVIO_MS;
const alerta = createAlerta(simulateLeituraFalha(maquina, instante), {
  alertaId: 'ale-0001',
  chamadoId: 'cha-0001',
});
const falha: EstadoFalha = { situacao: 'falha', alerta, alertaEnviado: false };
const tabelas = { estado: 'estado', historico: 'historico' };
const aberta = createEtapaAlerta(alerta);
const normalizada = createEtapaNormalizacao(falha, new Date(instante.getTime() + 1));
const createEtapaGravada = (etapa: typeof aberta, ordem: string) => ({
  Put: { TableName: 'historico', Item: { ...etapa, ordem }, ConditionExpression: 'attribute_not_exists(empresaId)' },
});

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
  assert.deepEqual(await createLeitorEstado(cliente, 'estado').getEstado(maquina), { situacao: 'normal' });
  assert.deepEqual(pedidos, [{ TableName: 'estado', Key: maquina, ConsistentRead: true }]);
});

test('a falha gravada volta como foi guardada', async () => {
  const { cliente } = createCliente(() => ({ Item: { ...maquina, ...falha } }));
  assert.deepEqual(await createLeitorEstado(cliente, 'estado').getEstado(maquina), falha);
});

test('estado de falha sem alerta válido é erro, não máquina normal', async () => {
  for (const invalido of [undefined, {}, { ...alerta, chamadoId: '' }, { ...alerta, medida: undefined }]) {
    const { cliente } = createCliente(() => ({ Item: { ...maquina, ...falha, alerta: invalido } }));
    await assert.rejects(createLeitorEstado(cliente, 'estado').getEstado(maquina), /sem um alerta válido/);
  }
});

test('cada gravação leva os dados e a condição certos, e a etapa entra junto com o estado', async () => {
  const { cliente, pedidos } = createCliente(() => ({}));
  const repositorio = createRepositorioEstado(cliente, tabelas);
  assert.equal(await repositorio.openFalha(alerta, reserva, aberta), true);
  assert.equal(await repositorio.claimEnvio(alerta, reserva), true);
  await repositorio.releaseEnvio(alerta, reserva);
  assert.equal(await repositorio.confirmEnvio(alerta), true);
  assert.equal(await repositorio.closeFalha(falha, normalizada), true);
  const mesmoChamado = 'situacao = :falha AND alerta.chamadoId = :chamadoId';
  assert.deepEqual(pedidos, [
    {
      TransactItems: [
        {
          Put: {
            TableName: 'estado',
            Item: { ...maquina, ...falha, envioReservadoAte: prazo, envioReservadoPor: 'reserva-1' },
            ConditionExpression: 'attribute_not_exists(empresaId) OR situacao = :normal',
            ExpressionAttributeValues: { ':normal': 'normal' },
          },
        },
        createEtapaGravada(aberta, 'cha-0001#2026-12-31T12:00:00.000Z#cha-0001:alerta:1'),
      ],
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
      TransactItems: [
        {
          Put: {
            TableName: 'estado',
            Item: { ...maquina, situacao: 'normal' },
            ConditionExpression: `${mesmoChamado} AND alertaEnviado = :enviado`,
            ExpressionAttributeValues: { ':falha': 'falha', ':chamadoId': 'cha-0001', ':enviado': false },
          },
        },
        createEtapaGravada(normalizada, 'cha-0001#2026-12-31T12:00:00.001Z#cha-0001:normalizacao:1'),
      ],
    },
  ]);
});

const createTransacaoCancelada = (...codigos: string[]) =>
  new TransactionCanceledException({ message: 'cancelada', $metadata: {}, CancellationReasons: codigos.map((Code) => ({ Code })) });

test('condição recusada ou disputa entre cliques é um retorno', async () => {
  const recusado = createRepositorioEstado(createCliente(throwCondicional).cliente, tabelas);
  assert.equal(await recusado.claimEnvio(alerta, reserva), false);
  await recusado.releaseEnvio(alerta, reserva);
  assert.equal(await recusado.confirmEnvio(alerta), false);
  const disputado = createCliente(() => {
    throw new TransactionConflictException({ message: 'disputa', $metadata: {} });
  });
  assert.equal(await createRepositorioEstado(disputado.cliente, tabelas).claimEnvio(alerta, reserva), false);
  for (const codigo of ['ConditionalCheckFailed', 'TransactionConflict']) {
    const { cliente } = createCliente(() => {
      throw createTransacaoCancelada(codigo, 'None');
    });
    const repositorio = createRepositorioEstado(cliente, tabelas);
    assert.equal(await repositorio.openFalha(alerta, reserva, aberta), false);
    assert.equal(await repositorio.closeFalha(falha, normalizada), false);
  }
});

test('outro erro do banco sobe, e não vira recusa', async () => {
  const erros = [
    new Error('banco fora do ar'),
    createTransacaoCancelada(),
    createTransacaoCancelada('ConditionalCheckFailed', 'ThrottlingError'),
  ];
  for (const erro of erros) {
    const { cliente } = createCliente(() => {
      throw erro;
    });
    const repositorio = createRepositorioEstado(cliente, tabelas);
    await assert.rejects(repositorio.openFalha(alerta, reserva, aberta), erro);
    await assert.rejects(repositorio.closeFalha(falha, normalizada), erro);
    await assert.rejects(repositorio.claimEnvio(alerta, reserva), erro);
  }
});

test('a repetição automática do SDK usa o mesmo identificador de transação', async () => {
  const identificadores: string[] = [];
  const handle = async ({ body }: { body: Uint8Array | string }) => {
    identificadores.push(JSON.parse(typeof body === 'string' ? body : new TextDecoder().decode(body)).ClientRequestToken);
    throw Object.assign(new Error('rede'), { name: 'TimeoutError' });
  };
  const cliente = new DynamoDBClient({
    region: 'us-east-1',
    credentials: { accessKeyId: 'ficticia', secretAccessKey: 'ficticia' },
    maxAttempts: 2,
    requestHandler: { handle } as never,
  });
  const repositorio = createRepositorioEstado(DynamoDBDocumentClient.from(cliente), tabelas);
  await assert.rejects(repositorio.closeFalha(falha, normalizada), /rede/);
  assert.equal(identificadores.length, 2);
  assert.ok(identificadores[0]);
  assert.equal(identificadores[0], identificadores[1]);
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
