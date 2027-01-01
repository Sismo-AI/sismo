import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createDependencias } from '../../src/clientes/create-dependencias.ts';
import { createServicoSensor } from '../../src/clientes/create-servico-sensor.ts';
import { createRepositorioContas } from '../../src/create-repositorio-contas.ts';
import { CONTAS, exemplo, maquina, MAQUINAS, ORIGEM } from '../create-dependencias.ts';

const identidade = { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-ana' };
const configuracao = {
  userPoolId: 'us-east-1_teste',
  clientId: 'cliente',
  tabelaContas: 'contas',
  funcaoLeitura: 'sensor-leitura',
  origemDaTela: ORIGEM,
  maquinas: MAQUINAS,
};

const createCliente = (resposta: object) => {
  const enviados: Record<string, unknown>[] = [];
  const send = async ({ input }: { input: Record<string, unknown> }) => {
    enviados.push(input);
    return resposta;
  };
  return { enviados, cliente: { send } as never };
};

test('liga cada configuração ao serviço certo', async () => {
  const banco = createCliente({ Item: CONTAS[0] });
  const funcoes = createCliente({ Payload: new TextEncoder().encode(JSON.stringify(exemplo)) });
  const dependencias = createDependencias(configuracao, { banco: banco.cliente, funcoes: funcoes.cliente });
  assert.deepEqual(await dependencias.contas.getConta(identidade), CONTAS[0]);
  assert.deepEqual(await dependencias.sensor.readLeitura(maquina), exemplo);
  assert.deepEqual([banco.enviados[0]?.TableName, funcoes.enviados[0]?.FunctionName], ['contas', 'sensor-leitura']);
  assert.deepEqual([dependencias.origemDaTela, dependencias.maquinas], [ORIGEM, MAQUINAS]);
  assert.deepEqual(await dependencias.verifyToken('a.b.c'), { erro: 'token_invalido' });
});

test('serviço da AWS que não responde é cancelado no prazo', { timeout: 5_000 }, async (contexto) => {
  const servidor = createServer(() => undefined);
  await new Promise<void>((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  contexto.after(() => {
    servidor.closeAllConnections();
    servidor.close();
  });
  const cliente = {
    region: 'us-east-1',
    endpoint: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    credentials: { accessKeyId: 'ficticio', secretAccessKey: 'ficticio' },
  };
  const contas = createRepositorioContas(DynamoDBDocumentClient.from(new DynamoDBClient(cliente)), { tabela: 'contas', prazoMs: 50 });
  const sensor = createServicoSensor(new LambdaClient(cliente), { funcaoLeitura: 'sensor-leitura', prazoMs: 50 });
  await assert.rejects(contas.getConta(identidade));
  await assert.rejects(sensor.readLeitura(maquina));
});
