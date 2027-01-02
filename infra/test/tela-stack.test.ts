import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';
import { createPreparo } from '../lib/create-preparo.ts';

const CONTA_FICTICIA = '123456789012';
const template = Template.fromStack(createAplicacao(CONTA_FICTICIA).tela);

test('só o papel do GitHub usa o papel que envia a tela', () => {
  const [papel] = Object.values(template.findResources('AWS::IAM::Role'));
  assert.equal(papel?.Properties.RoleName, 'sismo-envio-tela');
  const [confianca, ...outras] = papel.Properties.AssumeRolePolicyDocument.Statement;
  assert.deepEqual(outras, []);
  assert.deepEqual(confianca.Condition, {
    ArnEquals: {
      'aws:PrincipalArn': `arn:aws:iam::${CONTA_FICTICIA}:role/sismo-publicacao`,
    },
  });
  Template.fromStack(createPreparo(CONTA_FICTICIA).publicacao).hasResourceProperties('AWS::IAM::Role', { RoleName: 'sismo-publicacao' });
});

test('o envio só alcança a branch main do aplicativo da tela', () => {
  const [politica, ...outras] = Object.values(template.findResources('AWS::IAM::Policy'));
  assert.deepEqual(outras, []);
  const permissoes = politica?.Properties.PolicyDocument.Statement.map(({ Action, Resource }: { Action: unknown; Resource: unknown }) => [
    Action,
    JSON.stringify(Resource),
  ]);
  assert.deepEqual(permissoes[0][0], ['amplify:CreateDeployment', 'amplify:StartDeployment']);
  assert.match(permissoes[0][1], /"Tela[^}]*\},"\/branches\/main"\]\]\}$/);
  assert.deepEqual(permissoes[1][0], ['amplify:GetJob', 'amplify:StopJob']);
  assert.match(permissoes[1][1], /"Tela[^}]*\},"\/branches\/main\/jobs\/\*"\]\]\}$/);
  assert.equal(permissoes.length, 2);
});
