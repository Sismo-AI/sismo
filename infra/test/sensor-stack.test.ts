import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';

const { app, sensor } = createAplicacao('123456789012');
const montagem = app.synth();
const template = Template.fromStack(sensor);
const FUNCOES = ['sismo-sensor-comando', 'sismo-sensor-leitura'] as const;

function getFuncao(nome: (typeof FUNCOES)[number]) {
  const [funcao] = Object.values(template.findResources('AWS::Lambda::Function', { Properties: { FunctionName: nome } }));
  assert.ok(funcao, nome);
  return funcao.Properties;
}

function listPermissoes(nome: (typeof FUNCOES)[number]): { acoes: string[]; recurso: string }[] {
  const [papel] = getFuncao(nome).Role['Fn::GetAtt'];
  const politicas = Object.values(template.findResources('AWS::IAM::Policy', { Properties: { Roles: [{ Ref: papel }] } }));
  assert.equal(politicas.length, 1);
  return politicas[0]?.Properties.PolicyDocument.Statement.map(
    ({ Effect, Action, Resource }: { Effect: string; Action: string | string[]; Resource: Record<string, unknown> }) => {
      assert.equal(Effect, 'Allow');
      return { acoes: [Action].flat(), recurso: JSON.stringify(Resource) };
    },
  );
}

function readPacote(nome: (typeof FUNCOES)[number]): string {
  const [arquivo] = getFuncao(nome).Code.S3Key.split('.');
  return readFileSync(join(montagem.directory, `asset.${arquivo}`, 'index.js'), 'utf8');
}

test('o comando grava o estado e a etapa, envia o alerta e nada mais', () => {
  const [registros, estado, historico, fila, ...outras] = listPermissoes('sismo-sensor-comando');
  assert.deepEqual(registros?.acoes, ['logs:CreateLogStream', 'logs:PutLogEvents']);
  assert.deepEqual(estado?.acoes, ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem']);
  assert.match(estado?.recurso ?? '', /"Estado/);
  assert.deepEqual(historico?.acoes, ['dynamodb:PutItem']);
  assert.match(historico?.recurso ?? '', /sismo-historico:ExportsOutputFnGetAttHistorico[0-9A-F]{8}Arn/);
  assert.deepEqual(fila?.acoes, ['sqs:SendMessage']);
  assert.match(fila?.recurso ?? '', /Alertas/);
  assert.doesNotMatch(fila?.recurso ?? '', /AlertasComFalha/);
  assert.deepEqual(outras, []);
});

test('a leitura não consegue mudar o estado nem enviar alerta', () => {
  const [registros, estado, ...outras] = listPermissoes('sismo-sensor-leitura');
  assert.deepEqual(registros?.acoes, ['logs:CreateLogStream', 'logs:PutLogEvents']);
  assert.deepEqual(estado?.acoes, ['dynamodb:GetItem']);
  assert.match(estado?.recurso ?? '', /"Estado/);
  assert.deepEqual(outras, []);
});

test('os papéis só têm as permissões listadas', () => {
  template.resourceCountIs('AWS::IAM::Role', 2);
  template.allResourcesProperties('AWS::IAM::Role', {
    AssumeRolePolicyDocument: {
      Statement: [{ Action: 'sts:AssumeRole', Effect: 'Allow', Principal: { Service: 'lambda.amazonaws.com' } }],
    },
  });
  template.allResourcesProperties('AWS::IAM::Role', { ManagedPolicyArns: Match.absent(), Policies: Match.absent() });
});

test('o sensor não tem endereço público nem outro serviço autorizado a chamá-lo', () => {
  template.resourceCountIs('AWS::Lambda::Url', 0);
  template.resourceCountIs('AWS::Lambda::Permission', 0);
});

test('a tabela guarda uma linha por máquina de cada empresa', () => {
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    KeySchema: [
      { AttributeName: 'empresaId', KeyType: 'HASH' },
      { AttributeName: 'maquinaId', KeyType: 'RANGE' },
    ],
    AttributeDefinitions: [
      { AttributeName: 'empresaId', AttributeType: 'S' },
      { AttributeName: 'maquinaId', AttributeType: 'S' },
    ],
  });
});

test('as funções recebem as tabelas e o endereço da fila de alertas', () => {
  const [tabela] = Object.keys(template.findResources('AWS::DynamoDB::Table'));
  for (const nome of FUNCOES) {
    assert.deepEqual(getFuncao(nome).Environment.Variables.ESTADO_TABELA_NOME, { Ref: tabela });
  }
  const { ALERTAS_FILA_URL, HISTORICO_TABELA_NOME } = getFuncao('sismo-sensor-comando').Environment.Variables;
  assert.match(ALERTAS_FILA_URL['Fn::ImportValue'], /^sismo-mensagens:ExportsOutputRefAlertas[0-9A-F]{8}/);
  assert.match(HISTORICO_TABELA_NOME['Fn::ImportValue'], /^sismo-historico:ExportsOutputRefHistorico/);
});

for (const nome of FUNCOES) {
  test(`${nome} roda na versão do Node do repositório`, () => {
    const versao = readFileSync(join(import.meta.dirname, '../../.nvmrc'), 'utf8').trim();
    assert.equal(getFuncao(nome).Runtime, `nodejs${versao}.x`);
  });

  test(`${nome} recebe todas as variáveis que o código lê`, () => {
    const lidas = [...readPacote(nome).matchAll(/readVariavel\("([A-Z_]+)"\)/g)].map(([, variavel]) => variavel);
    assert.ok(lidas.length > 0);
    const recebidas = Object.keys(getFuncao(nome).Environment.Variables);
    assert.deepEqual(
      lidas.filter((variavel) => !recebidas.includes(variavel ?? '')),
      [],
    );
  });

  test(`${nome} aponta para a função que o pacote exporta`, () => {
    assert.equal(getFuncao(nome).Handler, 'index.handler');
    assert.match(readPacote(nome), /handler: \(\) => handler/);
  });
}

test('tabela e registros saem junto com o projeto, e os registros duram 14 dias', () => {
  template.allResources('AWS::DynamoDB::Table', { DeletionPolicy: 'Delete' });
  template.resourceCountIs('AWS::Logs::LogGroup', 2);
  template.allResources('AWS::Logs::LogGroup', { DeletionPolicy: 'Delete', Properties: { RetentionInDays: 14 } });
});

test('a fila e o histórico são publicados antes do sensor', () => {
  assert.deepEqual(sensor.dependencies.map((stack) => stack.stackName).sort(), ['sismo-historico', 'sismo-mensagens']);
});

test('o comando termina antes de vencer a reserva de envio do sensor', () => {
  const prazoMs = Number(/PRAZO_ENVIO_MS = ([\de]+);/.exec(readPacote('sismo-sensor-comando'))?.[1]);
  assert.ok(getFuncao('sismo-sensor-comando').Timeout * 1000 < prazoMs);
});
