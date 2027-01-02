import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';
import { createPreparo } from '../lib/create-preparo.ts';

const CONTA_FICTICIA = '123456789012';
const EMISSOR = 'token.actions.githubusercontent.com';
const template = Template.fromStack(createPreparo(CONTA_FICTICIA).publicacao);

interface Token {
  aud: string;
  sub: string;
  ref: string;
}

const REPOSITORIO = 'repo:Sismo-AI@374823998/sismo@1515606008';
const TOKEN_DA_PUBLICACAO: Token = { aud: 'sts.amazonaws.com', sub: `${REPOSITORIO}:environment:producao`, ref: 'refs/heads/main' };

function getConfianca() {
  const [papel] = Object.values(template.findResources('AWS::IAM::Role'));
  const declaracoes = papel?.Properties.AssumeRolePolicyDocument.Statement;
  assert.equal(declaracoes.length, 1);
  return declaracoes[0];
}

function isAceita(token: Token): boolean {
  const condicoes = getConfianca().Condition;
  assert.deepEqual(Object.keys(condicoes), ['StringEquals']);
  const recebido: Record<string, string> = { [`${EMISSOR}:aud`]: token.aud, [`${EMISSOR}:sub`]: token.sub, [`${EMISSOR}:ref`]: token.ref };
  return Object.entries(condicoes.StringEquals).every(([chave, valor]) => recebido[chave] === valor);
}

test('aceita a main no ambiente de produção deste repositório', () => {
  assert.equal(isAceita(TOKEN_DA_PUBLICACAO), true);
});

for (const [caso, diferenca] of Object.entries<Partial<Token>>({
  'um PR': { sub: `${REPOSITORIO}:pull_request`, ref: 'refs/pull/1/merge' },
  'outra branch que use o ambiente de produção': { ref: 'refs/heads/develop' },
  'a main sem passar pela aprovação': { sub: `${REPOSITORIO}:ref:refs/heads/main` },
  'outro ambiente': { sub: `${REPOSITORIO}:environment:teste` },
  'outro repositório': { sub: 'repo:Sismo-AI@374823998/outro@1:environment:producao' },
  'um repositório recriado com o mesmo nome': { sub: 'repo:Sismo-AI@1/sismo@2:environment:producao' },
  'um token feito para outro serviço': { aud: 'https://github.com/Sismo-AI' },
})) {
  test(`recusa ${caso}`, () => {
    assert.equal(isAceita({ ...TOKEN_DA_PUBLICACAO, ...diferenca }), false);
  });
}

test('só o GitHub entrega a identidade, e o acesso dura até uma hora', () => {
  const [[provedor, recurso] = []] = Object.entries(template.findResources('AWS::IAM::OIDCProvider'));
  assert.equal(recurso?.Properties.Url, `https://${EMISSOR}`);
  assert.deepEqual(recurso?.Properties.ClientIdList, ['sts.amazonaws.com']);
  const { Effect, Action, Principal } = getConfianca();
  assert.deepEqual(
    { Effect, Action, Principal },
    { Effect: 'Allow', Action: 'sts:AssumeRoleWithWebIdentity', Principal: { Federated: { Ref: provedor } } },
  );
  template.hasResourceProperties('AWS::IAM::Role', { MaxSessionDuration: 3600 });
});

test('o papel do GitHub só usa os papéis do CDK desta conta', () => {
  const papelDoCdk = (nome: string) => `arn:aws:iam::${CONTA_FICTICIA}:role/cdk-hnb659fds-${nome}-${CONTA_FICTICIA}-us-east-1`;
  template.resourceCountIs('AWS::IAM::Role', 1);
  template.resourceCountIs('AWS::IAM::Policy', 1);
  template.hasResourceProperties('AWS::IAM::Role', { ManagedPolicyArns: Match.absent(), Policies: Match.absent() });
  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: [
        {
          Effect: 'Allow',
          Action: 'sts:AssumeRole',
          Resource: ['deploy-role', 'file-publishing-role', 'lookup-role'].map(papelDoCdk),
        },
      ],
    },
  });
});

test('o preparo passa nas regras de segurança, com e sem conta', () => {
  assert.doesNotThrow(() => createPreparo(CONTA_FICTICIA).app.synth());
  assert.doesNotThrow(() => createPreparo(undefined).app.synth());
});

test('o workflow não publica o próprio acesso', () => {
  const nomes = createAplicacao(CONTA_FICTICIA)
    .app.synth()
    .stacks.map((stack) => stack.stackName);
  assert.equal(nomes.includes('sismo-publicacao'), false);
});

test('o workflow roda só na main, pede aprovação e esconde o número da conta', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/publicar.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  assert.match(workflow, /^on:\n {2}push:\n {4}branches: \[main\]\n\n/m);
  assert.match(workflow, /^permissions: \{\}$/m);
  assert.match(workflow, /^ {10}persist-credentials: false$/m);
  assert.match(workflow, /^ {4}environment: producao$/m);
  assert.match(workflow, /^ {10}mask-aws-account-id: true$/m);
});
