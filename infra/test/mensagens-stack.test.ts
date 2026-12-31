import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';
import { DURACAO_MAXIMA_DO_LEITOR } from '../lib/mensagens-stack.ts';

const template = Template.fromStack(createAplicacao('123456789012').mensagens);
const QUATORZE_DIAS = 14 * 24 * 60 * 60;

test('alerta que falha 3 vezes vai para a fila de falhas', () => {
  template.hasResourceProperties('AWS::SQS::Queue', {
    RedrivePolicy: {
      maxReceiveCount: 3,
      deadLetterTargetArn: { 'Fn::GetAtt': [Match.stringLikeRegexp('^AlertasComFalha'), 'Arn'] },
    },
  });
});

test('a fila de falhas guarda o alerta por 14 dias', () => {
  template.hasResourceProperties('AWS::SQS::Queue', { MessageRetentionPeriod: QUATORZE_DIAS, RedrivePolicy: Match.absent() });
});

test('o alerta fica escondido por mais tempo que a duração máxima do leitor', () => {
  const filas = Object.values(template.findResources('AWS::SQS::Queue', { Properties: { RedrivePolicy: Match.anyValue() } }));
  assert.equal(filas.length, 1);
  assert.ok(filas[0]?.Properties.VisibilityTimeout > DURACAO_MAXIMA_DO_LEITOR.toSeconds());
});

test('as filas são criptografadas e recusam conexão sem TLS', () => {
  template.resourceCountIs('AWS::SQS::Queue', 2);
  template.allResourcesProperties('AWS::SQS::Queue', { SqsManagedSseEnabled: true });
  template.resourceCountIs('AWS::SQS::QueuePolicy', 2);
  template.allResourcesProperties('AWS::SQS::QueuePolicy', {
    PolicyDocument: Match.objectLike({
      Statement: Match.arrayWith([Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } })]),
    }),
  });
});

test('as filas saem junto com o projeto', () => {
  template.allResources('AWS::SQS::Queue', { DeletionPolicy: 'Delete', UpdateReplacePolicy: 'Delete' });
});
