import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';

const { vendedor } = createAplicacao('123456789012');
const template = Template.fromStack(vendedor);
const [idTabela] = Object.keys(template.findResources('AWS::DynamoDB::Table'));

function getFuncao(nome: 'sismo-vendedor' | 'sismo-vendedor-cenario') {
  const [funcao] = Object.entries(template.findResources('AWS::Lambda::Function', { Properties: { FunctionName: nome } }));
  assert.ok(funcao, nome);
  return { id: funcao[0], ...funcao[1].Properties };
}

function readVariaveis(nome: 'sismo-vendedor' | 'sismo-vendedor-cenario') {
  return getFuncao(nome).Environment.Variables;
}

function listPermissoes(nome: 'sismo-vendedor' | 'sismo-vendedor-cenario') {
  const [papel] = getFuncao(nome).Role['Fn::GetAtt'];
  const [politica, ...outras] = Object.values(template.findResources('AWS::IAM::Policy', { Properties: { Roles: [{ Ref: papel }] } }));
  assert.deepEqual(outras, []);
  const [registros, ...permissoes] = politica?.Properties.PolicyDocument.Statement ?? [];
  assert.deepEqual(registros.Action, ['logs:CreateLogStream', 'logs:PutLogEvents']);
  return permissoes;
}

test('o público só alcança as quatro rotas do vendedor', () => {
  const rotas = Object.values(template.findResources('AWS::ApiGatewayV2::Route')).map(({ Properties }) => Properties.RouteKey);
  assert.deepEqual(rotas.sort(), ['GET /ofertas', 'GET /ofertas/{ofertaId}', 'GET /saude', 'POST /ofertas/{ofertaId}/comprar']);
  template.resourceCountIs('AWS::Lambda::Url', 0);
  template.allResourcesProperties('AWS::Lambda::Permission', {
    Principal: 'apigateway.amazonaws.com',
    FunctionName: { 'Fn::GetAtt': [getFuncao('sismo-vendedor').id, 'Arn'] },
  });
});

test('a função pública não troca o cenário, e a interna troca', () => {
  assert.equal(readVariaveis('sismo-vendedor').VENDEDOR_DEMONSTRACAO_ATIVA, 'false');
  assert.equal(readVariaveis('sismo-vendedor-cenario').VENDEDOR_DEMONSTRACAO_ATIVA, 'true');
});

test('o pagamento é conferido pelo facilitador da rede de teste e cabe no prazo', () => {
  assert.equal(readVariaveis('sismo-vendedor').X402_FACILITADOR_MODO, 'http');
  assert.equal(readVariaveis('sismo-vendedor').X402_FACILITADOR_URL, 'https://facilitator.payai.network');
  assert.equal(getFuncao('sismo-vendedor').Timeout, 29);
  assert.equal(getFuncao('sismo-vendedor-cenario').Timeout, 10);
});

test('as duas funções recebem a tabela, os recebedores e só variáveis que o vendedor lê', () => {
  const codigo = readFileSync(new URL('../../vendedor/src/config.ts', import.meta.url), 'utf8');
  for (const nome of ['sismo-vendedor', 'sismo-vendedor-cenario'] as const) {
    const variaveis = readVariaveis(nome);
    assert.deepEqual(variaveis.VENDEDOR_TABELA_DADOS, { Ref: idTabela });
    assert.equal(variaveis.VENDEDOR_RECEBEDOR_FORN_MANUTENCAO, `0x${'1'.repeat(40)}`);
    assert.equal(variaveis.VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS, `0x${'2'.repeat(40)}`);
    for (const variavel of Object.keys(variaveis)) assert.ok(codigo.includes(`'${variavel}'`), variavel);
  }
});

test('as rotas leem e gravam só a tabela do vendedor', () => {
  assert.deepEqual(listPermissoes('sismo-vendedor'), [
    { Effect: 'Allow', Action: ['dynamodb:GetItem', 'dynamodb:PutItem'], Resource: { 'Fn::GetAtt': [idTabela, 'Arn'] } },
  ]);
});

test('a troca de cenário só grava o item do cenário', () => {
  assert.deepEqual(listPermissoes('sismo-vendedor-cenario'), [
    {
      Effect: 'Allow',
      Action: 'dynamodb:PutItem',
      Resource: { 'Fn::GetAtt': [idTabela, 'Arn'] },
      Condition: { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['CONFIG#CENARIO_DEMONSTRACAO'] } },
    },
  ]);
});

test('a tabela usa a chave que o código do vendedor grava', () => {
  template.hasResourceProperties('AWS::DynamoDB::Table', { KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }] });
});

test('a entrada tem limite de uso e registra os acessos', () => {
  template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
    StageName: '$default',
    AccessLogSettings: { DestinationArn: Match.anyValue() },
    DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
  });
});
