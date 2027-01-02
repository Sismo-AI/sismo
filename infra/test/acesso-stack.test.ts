import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { createAplicacao } from '../lib/create-aplicacao.ts';

const { acesso, tela } = createAplicacao('123456789012');
const template = Template.fromStack(acesso);

function getCliente() {
  const [cliente] = Object.values(template.findResources('AWS::Cognito::UserPoolClient'));
  return cliente?.Properties;
}

test('ninguém consegue se cadastrar sozinho', () => {
  template.hasResourceProperties('AWS::Cognito::UserPool', { AdminCreateUserConfig: { AllowAdminCreateUserOnly: true } });
});

test('o convite leva o usuário, a senha temporária e o endereço da tela', () => {
  const [usuarios] = Object.values(template.findResources('AWS::Cognito::UserPool'));
  const convite = JSON.stringify(usuarios?.Properties.AdminCreateUserConfig.InviteMessageTemplate.EmailMessage);
  for (const trecho of ['{username}', '{####}', 'sismo-tela:']) assert.ok(convite.includes(trecho), trecho);
});

test('o login é por e-mail, sem diferenciar maiúsculas', () => {
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    UsernameAttributes: ['email'],
    UsernameConfiguration: { CaseSensitive: false },
  });
});

test('a empresa não muda depois de criada', () => {
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    Schema: [{ Name: 'empresaId', AttributeDataType: 'String', Mutable: false }],
  });
});

test('a tela lê a empresa e o e-mail, mas não consegue gravar nenhum dos dois', () => {
  assert.deepEqual(getCliente().ReadAttributes.sort(), ['custom:empresaId', 'email']);
  assert.deepEqual(getCliente().WriteAttributes, ['locale']);
});

test('a tela entra com a senha protegida, sem segredo e sem revelar quem tem conta', () => {
  assert.deepEqual(getCliente().ExplicitAuthFlows.sort(), ['ALLOW_REFRESH_TOKEN_AUTH', 'ALLOW_USER_SRP_AUTH']);
  assert.equal(getCliente().GenerateSecret, false);
  assert.equal(getCliente().AllowedOAuthFlowsUserPoolClient, false);
  assert.equal(getCliente().PreventUserExistenceErrors, 'ENABLED');
});

test('a regra da senha é a mesma que a tela explica', () => {
  const formulario = readFileSync(new URL('../../web/src/acesso/formulario-senha.tsx', import.meta.url), 'utf8');
  const minimo = Number(/pelo menos (\d+) caracteres/.exec(formulario)?.[1]);
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    Policies: {
      PasswordPolicy: {
        MinimumLength: minimo,
        RequireLowercase: true,
        RequireUppercase: true,
        RequireNumbers: true,
        RequireSymbols: true,
      },
    },
  });
});

test('caminhos internos da tela abrem a página, e arquivos não', () => {
  const [aplicativo] = Object.values(Template.fromStack(tela).findResources('AWS::Amplify::App'));
  assert.ok(aplicativo);
  const [regra, ...outras] = aplicativo.Properties.CustomRules;
  assert.deepEqual(outras, []);
  assert.equal(regra.Target, '/index.html');
  assert.equal(regra.Status, '200');
  const caminho = new RegExp(regra.Source.slice(2, -2));
  for (const interno of ['/', '/chamados/1', '/aprovacoes']) assert.match(interno, caminho);
  for (const arquivo of ['/estilo.css', '/assets/index-Ab1.js', '/foto.jpeg', '/icone.svg']) assert.doesNotMatch(arquivo, caminho);
});

test('o Amplify não publica sozinho nem recebe acesso ao GitHub', () => {
  const template = Template.fromStack(tela);
  template.hasResourceProperties('AWS::Amplify::Branch', { EnableAutoBuild: false });
  template.hasResourceProperties('AWS::Amplify::App', {
    Repository: Match.absent(),
    AccessToken: Match.absent(),
    OauthToken: Match.absent(),
  });
});
