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
const falha: EstadoFalha = {
  situacao: 'falha',
  alerta,
  alertaEnviado: false,
  falhas: [{ detectadoEm: '2026-12-31T11:30:00.000Z', fim: '2026-12-31T11:31:00.000Z' }],
};
const encerradas = [...falha.falhas, { detectadoEm: alerta.detectadoEm, fim: '2026-12-31T12:00:00.001Z' }];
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
  assert.deepEqual(await createLeitorEstado(cliente, 'estado').getEstado(maquina), { situacao: 'normal', falhas: [] });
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

test('falhas encerradas voltam do banco, e um registro sem elas continua valendo', async () => {
  const normal = { ...maquina, situacao: 'normal', falhas: encerradas };
  const readEstado = (Item: object) => createLeitorEstado(createCliente(() => ({ Item })).cliente, 'estado').getEstado(maquina);
  assert.deepEqual(await readEstado(normal), { situacao: 'normal', falhas: encerradas });
  assert.deepEqual(await readEstado({ ...maquina, situacao: 'normal' }), { situacao: 'normal', falhas: [] });
  assert.deepEqual(await readEstado({ ...maquina, ...falha, falhas: undefined }), { ...falha, falhas: [] });
  for (const falhas of ['texto', [null], [{ detectadoEm: 'ontem', fim: 'hoje' }], [{ fim: alerta.detectadoEm }]]) {
    await assert.rejects(readEstado({ ...normal, falhas }), /falha encerrada inválida/);
  }
});

test('cada gravação leva os dados e a condição certos, e a etapa entra junto com o estado', async () => {
  const { cliente, pedidos } = createCliente(() => ({}));
  const repositorio = createRepositorioEstado(cliente, tabelas);
  assert.equal(await repositorio.openFalha(alerta, reserva, aberta, falha.falhas), true);
  assert.equal(await repositorio.claimEnvio(alerta, reserva), true);
  await repositorio.releaseEnvio(alerta, reserva);
  assert.equal(await repositorio.confirmEnvio(alerta), true);
  assert.equal(await repositorio.closeFalha(falha, normalizada, encerradas), true);
  const mesmoChamado = 'situacao = :falha AND alerta.chamadoId = :chamadoId';
  assert.deepEqual(pedidos, [
    {
      TransactItems: [
        {
          Put: {
            TableName: 'estado',
            Item: { ...maquina, ...falha, envioReservadoAte: prazo, envioReservadoPor: 'reserva-1' },
            ConditionExpression:
              'attribute_not_exists(empresaId) OR (situacao = :normal AND (attribute_not_exists(falhas) OR falhas = :falhas))',
            ExpressionAttributeValues: { ':normal': 'normal', ':falhas': falha.falhas },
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
            Item: { ...maquina, situacao: 'normal', falhas: encerradas },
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

test('condição recusada é um retorno, sem nova tentativa', async () => {
  const recusado = createRepositorioEstado(createCliente(throwCondicional).cliente, tabelas);
  assert.equal(await recusado.claimEnvio(alerta, reserva), false);
  await recusado.releaseEnvio(alerta, reserva);
  assert.equal(await recusado.confirmEnvio(alerta), false);
  const { cliente, pedidos } = createCliente(() => {
    throw createTransacaoCancelada('ConditionalCheckFailed', 'None');
  });
  const repositorio = createRepositorioEstado(cliente, tabelas);
  assert.equal(await repositorio.openFalha(alerta, reserva, aberta, falha.falhas), false);
  assert.equal(await repositorio.closeFalha(falha, normalizada, encerradas), false);
  assert.equal(pedidos.length, 2);
});

const disputaSimples = new TransactionConflictException({ message: 'disputa', $metadata: {} });
const disputaTransacao = createTransacaoCancelada('TransactionConflict', 'None');

function createRepositorioComRespostas(...respostas: (Error | null)[]) {
  const { cliente, pedidos } = createCliente(() => {
    const resposta = respostas.length > 1 ? respostas.shift() : respostas[0];
    if (resposta) throw resposta;
    return {};
  });
  return { repositorio: createRepositorioEstado(cliente, tabelas), pedidos };
}

test('disputa entre comandos é repetida até o banco aceitar ou recusar', async () => {
  const recusaSimples = new ConditionalCheckFailedException({ message: 'recusada', $metadata: {} });
  const recusaTransacao = createTransacaoCancelada('ConditionalCheckFailed', 'None');
  const gravacoes = [
    { nome: 'claimEnvio', disputa: disputaSimples, recusa: recusaSimples },
    { nome: 'confirmEnvio', disputa: disputaSimples, recusa: recusaSimples },
    { nome: 'openFalha', disputa: disputaTransacao, recusa: recusaTransacao },
    { nome: 'closeFalha', disputa: disputaTransacao, recusa: recusaTransacao },
  ] as const;
  const gravar = (repositorio: ReturnType<typeof createRepositorioEstado>, nome: (typeof gravacoes)[number]['nome']) =>
    ({
      claimEnvio: () => repositorio.claimEnvio(alerta, reserva),
      confirmEnvio: () => repositorio.confirmEnvio(alerta),
      openFalha: () => repositorio.openFalha(alerta, reserva, aberta, falha.falhas),
      closeFalha: () => repositorio.closeFalha(falha, normalizada, encerradas),
    })[nome]();
  for (const { nome, disputa, recusa } of gravacoes) {
    for (const fim of [null, recusa]) {
      const { repositorio, pedidos } = createRepositorioComRespostas(disputa, fim);
      assert.equal(await gravar(repositorio, nome), fim === null, nome);
      assert.equal(pedidos.length, 2, nome);
    }
  }
  const { repositorio, pedidos } = createRepositorioComRespostas(disputaSimples, null);
  await repositorio.releaseEnvio(alerta, reserva);
  assert.equal(pedidos.length, 2);
});

test('disputa que não acaba é recusa antes do envio e erro depois dele', async () => {
  const simples = createRepositorioComRespostas(disputaSimples).repositorio;
  const transacao = createRepositorioComRespostas(disputaTransacao).repositorio;
  const resultados = await Promise.all([
    simples.claimEnvio(alerta, reserva),
    transacao.openFalha(alerta, reserva, aberta, falha.falhas),
    transacao.closeFalha(falha, normalizada, encerradas),
    assert.rejects(simples.confirmEnvio(alerta), disputaSimples),
    assert.rejects(simples.releaseEnvio(alerta, reserva), disputaSimples),
  ]);
  assert.deepEqual(resultados.slice(0, 3), [false, false, false]);
});

test('outro erro do banco sobe, e não vira recusa', async () => {
  const erros = [
    new Error('banco fora do ar'),
    createTransacaoCancelada(),
    createTransacaoCancelada('ConditionalCheckFailed', 'ThrottlingError'),
    createTransacaoCancelada('TransactionConflict', 'ThrottlingError'),
  ];
  for (const erro of erros) {
    const { cliente } = createCliente(() => {
      throw erro;
    });
    const repositorio = createRepositorioEstado(cliente, tabelas);
    await assert.rejects(repositorio.openFalha(alerta, reserva, aberta, falha.falhas), erro);
    await assert.rejects(repositorio.closeFalha(falha, normalizada, encerradas), erro);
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
  await assert.rejects(repositorio.closeFalha(falha, normalizada, encerradas), /rede/);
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
