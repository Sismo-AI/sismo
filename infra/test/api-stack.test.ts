import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';

const { app, api } = createAplicacao('123456789012');
const montagem = app.synth();
const template = Template.fromStack(api);

function getFuncao(nome: 'sismo-api' | 'sismo-api-chat') {
  const [funcao] = Object.entries(template.findResources('AWS::Lambda::Function', { Properties: { FunctionName: nome } }));
  assert.ok(funcao, nome);
  return { id: funcao[0], ...funcao[1].Properties };
}

function listPermissoes(nome: 'sismo-api' | 'sismo-api-chat'): { acoes: string[]; recursos: string }[] {
  const [papel] = getFuncao(nome).Role['Fn::GetAtt'];
  const politicas = Object.values(template.findResources('AWS::IAM::Policy', { Properties: { Roles: [{ Ref: papel }] } }));
  assert.equal(politicas.length, 1);
  return politicas[0]?.Properties.PolicyDocument.Statement.map(
    ({ Effect, Action, Resource }: { Effect: string; Action: string | string[]; Resource: unknown }) => {
      assert.equal(Effect, 'Allow');
      return { acoes: [Action].flat(), recursos: JSON.stringify(Resource) };
    },
  );
}

function listVariaveis(nome: 'sismo-api' | 'sismo-api-chat', lista: RegExp): string[] {
  const [arquivo] = getFuncao(nome).Code.S3Key.split('.');
  const pacote = readFileSync(join(montagem.directory, `asset.${arquivo}`, 'index.js'), 'utf8');
  const [, itens] = lista.exec(pacote) ?? [];
  return [...(itens ?? '').matchAll(/"([A-Z_]+)"/g)].map(([, variavel]) => variavel ?? '');
}

test('toda rota exige o login do Cognito, conferido para o cliente da tela', () => {
  template.resourceCountIs('AWS::ApiGatewayV2::Route', 3);
  template.allResourcesProperties('AWS::ApiGatewayV2::Route', { AuthorizationType: 'JWT', AuthorizerId: Match.anyValue() });
  const [autorizador] = Object.values(template.findResources('AWS::ApiGatewayV2::Authorizer'));
  assert.ok(autorizador);
  assert.deepEqual(autorizador.Properties.IdentitySource, ['$request.header.Authorization']);
  assert.match(JSON.stringify(autorizador.Properties.JwtConfiguration.Audience), /sismo-acesso:.*Tela/);
  const [endereco, usuarios, ...outras] = autorizador.Properties.JwtConfiguration.Issuer['Fn::Join'][1];
  assert.equal(endereco, 'https://cognito-idp.us-east-1.amazonaws.com/');
  assert.match(usuarios['Fn::ImportValue'], /^sismo-acesso:ExportsOutputRefUsuarios[0-9A-F]{8}/);
  assert.deepEqual(outras, []);
});

test('só a tela pode chamar a api pelo navegador', () => {
  const [entrada] = Object.values(template.findResources('AWS::ApiGatewayV2::Api'));
  assert.ok(entrada);
  const { AllowOrigins, AllowMethods, AllowHeaders } = entrada.Properties.CorsConfiguration;
  assert.equal(AllowOrigins.length, 1);
  assert.match(JSON.stringify(AllowOrigins), /https:\/\/main\..*sismo-tela:/);
  assert.deepEqual(AllowMethods, ['GET', 'POST', 'PATCH']);
  assert.deepEqual(AllowHeaders, ['authorization', 'content-type']);
});

test('a entrada tem limite de uso e registra os acessos', () => {
  template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
    StageName: '$default',
    AccessLogSettings: { DestinationArn: Match.anyValue(), Format: Match.serializedJson(Match.objectLike({ caminho: '$context.path' })) },
    DefaultRouteSettings: { ThrottlingRateLimit: 20, ThrottlingBurstLimit: 40 },
  });
});

test('as rotas usam só as próprias tabelas, o Cognito, o sensor, a troca de cenário e o chat', () => {
  const [registros, tabelas, acesso, funcoes, ...outras] = listPermissoes('sismo-api');
  assert.deepEqual(registros?.acoes, ['logs:CreateLogStream', 'logs:PutLogEvents']);
  assert.deepEqual(tabelas?.acoes, ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:UpdateItem']);
  assert.match(tabelas?.recursos ?? '', /^\[\{[^}]*"Contas[^}]*\},\{[^}]*"Conversas[^}]*\}\]$/);
  assert.deepEqual(acesso?.acoes, ['cognito-idp:AdminCreateUser', 'cognito-idp:AdminGetUser']);
  assert.match(acesso?.recursos ?? '', /sismo-acesso:.*Usuarios/);
  assert.deepEqual(funcoes?.acoes, ['lambda:InvokeFunction']);
  const chamadas = JSON.parse(funcoes?.recursos ?? '[]') as Record<string, unknown>[];
  assert.equal(chamadas.length, 4);
  for (const funcao of [/"Chat/, /sismo-sensor:[^"]*Leitura/, /sismo-sensor:[^"]*Comando/, /sismo-vendedor:[^"]*Cenario/])
    assert.equal(chamadas.filter((chamada) => funcao.test(JSON.stringify(chamada))).length, 1, String(funcao));
  assert.deepEqual(outras, []);
});

test('o chat só lê e atualiza a conversa', () => {
  const [registros, conversas, ...outras] = listPermissoes('sismo-api-chat');
  assert.deepEqual(registros?.acoes, ['logs:CreateLogStream', 'logs:PutLogEvents']);
  assert.deepEqual(conversas?.acoes, ['dynamodb:Query', 'dynamodb:UpdateItem']);
  assert.match(conversas?.recursos ?? '', /"Conversas/);
  assert.deepEqual(outras, []);
});

test('só o API Gateway foi autorizado a chamar as rotas, e ninguém de fora chama o chat', () => {
  template.resourceCountIs('AWS::Lambda::Url', 0);
  template.allResourcesProperties('AWS::Lambda::Permission', {
    Principal: 'apigateway.amazonaws.com',
    FunctionName: { 'Fn::GetAtt': [getFuncao('sismo-api').id, 'Arn'] },
  });
});

test('um pedido de chat não é repetido pela AWS nem atendido com mais de um minuto', () => {
  template.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
    FunctionName: { Ref: getFuncao('sismo-api-chat').id },
    MaximumRetryAttempts: 0,
    MaximumEventAgeInSeconds: 60,
  });
});

test('as funções recebem todas as variáveis obrigatórias', () => {
  const casos = [
    ['sismo-api', /\bVARIAVEIS = \[([^\]]+)\]/],
    ['sismo-api-chat', /\brequireVariaveis\(\[([^\]]+)\]/],
  ] as const;
  for (const [nome, lista] of casos) {
    const obrigatorias = listVariaveis(nome, lista);
    assert.ok(obrigatorias.length > 0, nome);
    const recebidas = Object.keys(getFuncao(nome).Environment.Variables);
    assert.deepEqual(
      obrigatorias.filter((variavel) => !recebidas.includes(variavel)),
      [],
    );
  }
});

test('cada variável aponta para o recurso certo', () => {
  const [idContas] = Object.keys(
    template.findResources('AWS::DynamoDB::Table', {
      Properties: { KeySchema: Match.arrayWith([Match.objectLike({ AttributeName: 'usuarioId' })]) },
    }),
  );
  const [idConversas] = Object.keys(
    template.findResources('AWS::DynamoDB::Table', {
      Properties: { KeySchema: Match.arrayWith([Match.objectLike({ AttributeName: 'chave' })]) },
    }),
  );
  const [entrada] = Object.values(template.findResources('AWS::ApiGatewayV2::Api'));
  const {
    MAQUINAS,
    COGNITO_USER_POOL_ID,
    COGNITO_CLIENT_ID,
    SENSOR_LEITURA_FUNCAO_NOME,
    SENSOR_COMANDO_FUNCAO_NOME,
    VENDEDOR_CENARIO_FUNCAO_NOME,
    TELA_ORIGEM,
    ...internas
  } = getFuncao('sismo-api').Environment.Variables;
  assert.deepEqual(internas, {
    DEMONSTRACAO_MAQUINA_ID: 'maq-m204',
    CONTAS_TABELA_NOME: { Ref: idContas },
    CONVERSAS_TABELA_NOME: { Ref: idConversas },
    CHAT_RESPOSTA_FUNCAO_NOME: { Ref: getFuncao('sismo-api-chat').id },
  });
  assert.match(COGNITO_USER_POOL_ID['Fn::ImportValue'], /^sismo-acesso:ExportsOutputRefUsuarios[0-9A-F]{8}/);
  assert.match(COGNITO_CLIENT_ID['Fn::ImportValue'], /^sismo-acesso:ExportsOutputRefUsuariosTela/);
  assert.match(SENSOR_LEITURA_FUNCAO_NOME['Fn::ImportValue'], /^sismo-sensor:ExportsOutputRefLeitura/);
  assert.match(SENSOR_COMANDO_FUNCAO_NOME['Fn::ImportValue'], /^sismo-sensor:ExportsOutputRefComando/);
  assert.match(VENDEDOR_CENARIO_FUNCAO_NOME['Fn::ImportValue'], /^sismo-vendedor:ExportsOutputRefCenario/);
  assert.deepEqual([TELA_ORIGEM], entrada?.Properties.CorsConfiguration.AllowOrigins);
  assert.match(TELA_ORIGEM['Fn::Join'][1].at(-1)['Fn::ImportValue'], /^sismo-tela:.*DefaultDomain[0-9A-F]{8}$/);
  assert.deepEqual(JSON.parse(MAQUINAS), [{ empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204', nome: 'Motor M-204' }]);
  assert.deepEqual(getFuncao('sismo-api-chat').Environment.Variables, { CONVERSAS_TABELA_NOME: { Ref: idConversas } });
});

test('as rotas respondem antes do limite do API Gateway, e o chat tem tempo para o agente', () => {
  assert.equal(getFuncao('sismo-api').Timeout, 29);
  assert.equal(getFuncao('sismo-api-chat').Timeout, 110);
});

test('cada tabela separa os dados por empresa e sai junto com o projeto', () => {
  const tabelas = Object.values(template.findResources('AWS::DynamoDB::Table'));
  assert.deepEqual(
    tabelas.map(({ Properties }) => Properties.KeySchema.map(({ AttributeName }: { AttributeName: string }) => AttributeName)),
    [
      ['empresaId', 'usuarioId'],
      ['empresaId', 'chave'],
    ],
  );
  template.allResources('AWS::DynamoDB::Table', { DeletionPolicy: 'Delete' });
});
