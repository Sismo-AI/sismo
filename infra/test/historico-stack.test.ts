import { test } from 'node:test';
import { Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';

const template = Template.fromStack(createAplicacao('123456789012').historico);

test('o histórico separa as etapas por empresa e guarda em ordem', () => {
  template.resourceCountIs('AWS::DynamoDB::Table', 1);
  template.hasResourceProperties('AWS::DynamoDB::Table', {
    KeySchema: [
      { AttributeName: 'empresaId', KeyType: 'HASH' },
      { AttributeName: 'ordem', KeyType: 'RANGE' },
    ],
    AttributeDefinitions: [
      { AttributeName: 'empresaId', AttributeType: 'S' },
      { AttributeName: 'ordem', AttributeType: 'S' },
    ],
  });
});

test('cada etapa nova fica disponível para os avisos por e-mail', () => {
  template.hasResourceProperties('AWS::DynamoDB::Table', { StreamSpecification: { StreamViewType: 'NEW_IMAGE' } });
});

test('o histórico sai junto com o projeto', () => {
  template.allResources('AWS::DynamoDB::Table', { DeletionPolicy: 'Delete', UpdateReplacePolicy: 'Delete' });
});
