import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createRepositorioAvisos } from '../../src/avisos/create-repositorio-avisos.ts';
import { createCorreio } from '../../src/clientes/create-correio.ts';
import { createDependencias, createDependenciasAvisos, createDependenciasChat } from '../../src/clientes/create-dependencias.ts';
import { createServicoAcesso } from '../../src/clientes/create-servico-acesso.ts';
import { createServicoSensor } from '../../src/clientes/create-servico-sensor.ts';
import { createRepositorioContas } from '../../src/create-repositorio-contas.ts';
import { createRepositorioEquipe } from '../../src/equipe/create-repositorio-equipe.ts';
import { CONTAS, exemplo, maquina, MAQUINAS, ORIGEM } from '../create-dependencias.ts';

const identidade = { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-ana' };
const configuracao = {
  userPoolId: 'us-east-1_teste',
  clientId: 'cliente',
  tabelaContas: 'contas',
  funcaoLeitura: 'sensor-leitura',
  tabelaConversas: 'conversas',
  funcaoResposta: 'chat-resposta',
  origemDaTela: ORIGEM,
  maquinas: MAQUINAS,
  demonstracao: null,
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
  const dependencias = createDependencias(configuracao, {
    banco: banco.cliente,
    funcoes: funcoes.cliente,
    login: createCliente({}).cliente,
  });
  assert.deepEqual(await dependencias.contas.getConta(identidade), CONTAS[0]);
  assert.deepEqual(await dependencias.sensor.readLeitura(maquina), exemplo);
  assert.deepEqual([banco.enviados[0]?.TableName, funcoes.enviados[0]?.FunctionName], ['contas', 'sensor-leitura']);
  assert.deepEqual([dependencias.origemDaTela, dependencias.maquinas], [ORIGEM, MAQUINAS]);
  assert.deepEqual(await dependencias.verifyToken('a.b.c'), { erro: 'token_invalido' });
});

test('o chat usa a tabela de conversas e chama a segunda função sem esperar a resposta', async () => {
  const banco = createCliente({});
  const funcoes = createCliente({});
  const { chat, conversa } = createDependencias(configuracao, {
    banco: banco.cliente,
    funcoes: funcoes.cliente,
    login: createCliente({}).cliente,
  });
  const pedido = { empresaId: maquina.empresaId, chamadoId: 'cha-0001', mensagemId: 'msg-1', tentativaEm: '2026-12-29T12:10:00.000Z' };
  await chat.startResposta(pedido);
  await conversa.getMensagem(pedido);
  await createDependenciasChat(configuracao, { banco: banco.cliente }).conversa.getMensagem(pedido);
  assert.deepEqual(funcoes.enviados, [{ FunctionName: 'chat-resposta', InvocationType: 'Event', Payload: JSON.stringify(pedido) }]);
  assert.deepEqual(
    banco.enviados.map(({ TableName }) => TableName),
    ['conversas', 'conversas'],
  );
});

test('a equipe usa a tabela de contas e o grupo de usuários configurado', async () => {
  const banco = createCliente({});
  const login = createCliente({});
  const { acesso, equipe } = createDependencias(configuracao, {
    banco: banco.cliente,
    funcoes: createCliente({}).cliente,
    login: login.cliente,
  });
  await equipe.changePapel({ ...identidade, papel: 'comum' });
  await acesso.sendSenha('lia@exemplo.com');
  assert.match(JSON.stringify(banco.enviados), /"TableName":"contas"/);
  assert.equal(login.enviados[0]?.UserPoolId, 'us-east-1_teste');
});

test('os avisos usam as tabelas certas e mandam o e-mail pelo remetente configurado', async () => {
  const banco = createCliente({});
  const correio = createCliente({});
  const dependencias = createDependenciasAvisos(
    { ...configuracao, tabelaAvisos: 'avisos', remetente: 'sismo@exemplo.com' },
    { banco: banco.cliente, email: correio.cliente },
  );
  await dependencias.contas.listContas(maquina.empresaId);
  await dependencias.avisos.markEnviado({ ...identidade, momento: 'resolvido', avisoId: 'cha-0001:1', prazoEm: '' });
  await dependencias.correio.sendEmail({ para: 'ana@exemplo.com', assunto: 'Assunto', texto: 'Texto', html: '<p>Texto</p>' });
  assert.deepEqual(
    banco.enviados.map(({ TableName }) => TableName),
    ['contas', 'avisos'],
  );
  const toTexto = (Data: string) => ({ Data, Charset: 'UTF-8' });
  assert.deepEqual(correio.enviados, [
    {
      FromEmailAddress: 'sismo@exemplo.com',
      Destination: { ToAddresses: ['ana@exemplo.com'] },
      Content: { Simple: { Subject: toTexto('Assunto'), Body: { Text: toTexto('Texto'), Html: toTexto('<p>Texto</p>') } } },
    },
  ]);
});

test('com a demonstração ligada, cada comando vai para a função certa, só com o que o contrato pede', async () => {
  const banco = createCliente({});
  const funcoes = createCliente({});
  const demonstracao = { maquinaId: 'maq-m204', funcaoComando: 'sensor-comando', funcaoCenario: 'vendedor-cenario' };
  const { sensor, vendedor } = createDependencias(
    { ...configuracao, demonstracao },
    { banco: banco.cliente, funcoes: funcoes.cliente, login: createCliente({}).cliente },
  );
  await sensor.runComando({ ...maquina, acao: 'simular_falha' });
  await vendedor.changeCenario({ cenario: 'compra_bloqueada' });
  assert.deepEqual(funcoes.enviados, [
    { FunctionName: 'sensor-comando', Payload: JSON.stringify({ ...maquina, acao: 'simular_falha' }) },
    { FunctionName: 'vendedor-cenario', Payload: JSON.stringify({ cenario: 'compra_bloqueada' }) },
  ]);
});

test('com a demonstração desligada, nenhum comando sai da api', async () => {
  const funcoes = createCliente({});
  const { sensor, vendedor } = createDependencias(configuracao, {
    banco: createCliente({}).cliente,
    funcoes: funcoes.cliente,
    login: createCliente({}).cliente,
  });
  await assert.rejects(sensor.runComando({ ...maquina, acao: 'normalizar' }));
  await assert.rejects(vendedor.changeCenario({ cenario: 'reparo_concluido' }));
  assert.deepEqual(funcoes.enviados, []);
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
  const contas = createRepositorioContas(DynamoDBDocumentClient.from(new DynamoDBClient(cliente)), {
    tabela: 'contas',
    prazoMs: 50,
    writeRegistro: () => undefined,
  });
  const sensor = createServicoSensor(new LambdaClient(cliente), { funcaoLeitura: 'sensor-leitura', prazoMs: 50 });
  await assert.rejects(contas.getConta(identidade));
  await assert.rejects(sensor.readLeitura(maquina));
  await assert.rejects(contas.listContas(maquina.empresaId));
  const acesso = createServicoAcesso(new CognitoIdentityProviderClient({ ...cliente }), { userPoolId: 'us-east-1_teste', prazoMs: 50 });
  await assert.rejects(acesso.createAcesso({ empresaId: maquina.empresaId, email: 'lia@exemplo.com' }));
  await assert.rejects(acesso.sendSenha('lia@exemplo.com'));
  const equipe = createRepositorioEquipe(DynamoDBDocumentClient.from(new DynamoDBClient(cliente)), { tabela: 'contas', prazoMs: 50 });
  await assert.rejects(equipe.changePapel({ ...identidade, papel: 'comum' }));
  const avisos = createRepositorioAvisos(DynamoDBDocumentClient.from(new DynamoDBClient(cliente)), { tabela: 'avisos', prazoMs: 50 });
  const marca = { ...identidade, momento: 'resolvido', avisoId: 'cha-0001:1', prazoEm: '2026-12-29T12:10:20.000Z' };
  await assert.rejects(avisos.claimEnvio(marca, '2026-12-29T12:10:00.000Z'));
  await assert.rejects(avisos.markEnviado(marca));
  await assert.rejects(avisos.markFalhou(marca));
  const correio = createCorreio(new SESv2Client(cliente), { remetente: 'sismo@exemplo.com', prazoMs: 50 });
  await assert.rejects(correio.sendEmail({ para: 'ana@exemplo.com', assunto: 'a', texto: 'b', html: 'c' }));
});
