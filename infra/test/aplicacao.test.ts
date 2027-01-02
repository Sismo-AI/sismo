import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { App } from 'aws-cdk-lib';
import { Effect, PolicyStatement, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { Queue } from 'aws-cdk-lib/aws-sqs';
import { createAplicacao } from '../lib/create-aplicacao.ts';

const CONTA_FICTICIA = '123456789012';

function assertBloqueio(app: App, regra: string): void {
  assert.throws(() => app.synth(), { name: 'ValidationFailed' });
  assert.ok(readFileSync(join(app.outdir, 'validation-report.json'), 'utf8').includes(regra), regra);
}

test('monta sem conta da AWS, como na verificação do PR', () => {
  assert.doesNotThrow(() => createAplicacao(undefined).app.synth());
});

test('monta com a conta de quem publica', () => {
  const { app, mensagens } = createAplicacao(CONTA_FICTICIA);
  assert.equal(mensagens.account, CONTA_FICTICIA);
  assert.doesNotThrow(() => app.synth());
});

test('ignora a região configurada no computador e usa só us-east-1', () => {
  const anterior = process.env.CDK_DEFAULT_REGION;
  process.env.CDK_DEFAULT_REGION = 'sa-east-1';
  try {
    const { app } = createAplicacao(CONTA_FICTICIA);
    assert.deepEqual(
      app.synth().stacks.map((stack) => stack.environment.region),
      ['us-east-1', 'us-east-1', 'us-east-1'],
    );
  } finally {
    if (anterior === undefined) delete process.env.CDK_DEFAULT_REGION;
    else process.env.CDK_DEFAULT_REGION = anterior;
  }
});

test('barra permissão com curinga sem motivo registrado', () => {
  const { app, mensagens } = createAplicacao(CONTA_FICTICIA);
  const papel = new Role(mensagens, 'PapelDeTeste', { assumedBy: new ServicePrincipal('lambda.amazonaws.com') });
  papel.addToPolicy(new PolicyStatement({ effect: Effect.ALLOW, actions: ['kms:Sign'], resources: ['*'] }));
  assertBloqueio(app, 'AwsSolutions-IAM5');
});

test('barra fila que aceita conexão sem TLS', () => {
  const { app, mensagens } = createAplicacao(CONTA_FICTICIA);
  new Queue(mensagens, 'FilaDeTeste', { enforceSSL: false });
  assertBloqueio(app, 'AwsSolutions-SQS4');
});
