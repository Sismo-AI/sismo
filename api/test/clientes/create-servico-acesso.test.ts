import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServicoAcesso } from '../../src/clientes/create-servico-acesso.ts';

const pedido = { empresaId: 'emp-alimentos-ficticia', email: 'lia@exemplo.com' };
const comum = { UserPoolId: 'us-east-1_teste', Username: pedido.email };
const sub = { Name: 'sub', Value: 'usu-lia' };
const falhar = (name: string) => () => Promise.reject(Object.assign(new Error('recusado'), { name }));

function createAcesso(...respostas: (() => Promise<unknown>)[]) {
  const enviados: unknown[] = [];
  const send = ({ input }: { input: unknown }) => {
    enviados.push(input);
    return (respostas.shift() ?? (async () => ({})))();
  };
  return { enviados, acesso: createServicoAcesso({ send } as never, { userPoolId: comum.UserPoolId, prazoMs: 1000 }) };
}

test('cria o login com a empresa e pede ao Cognito a senha temporária por e-mail', async () => {
  const { acesso, enviados } = createAcesso(async () => ({ User: { Attributes: [sub] } }));
  const esperado = { usuarioId: 'usu-lia', empresaId: pedido.empresaId, isNovo: true, isSenhaPendente: true };
  assert.deepEqual(await acesso.createAcesso(pedido), esperado);
  await acesso.sendSenha(pedido.email);
  assert.deepEqual(enviados, [
    {
      ...comum,
      UserAttributes: [
        { Name: 'email', Value: pedido.email },
        { Name: 'email_verified', Value: 'true' },
        { Name: 'custom:empresaId', Value: pedido.empresaId },
      ],
      DesiredDeliveryMediums: ['EMAIL'],
    },
    { ...comum, MessageAction: 'RESEND', DesiredDeliveryMediums: ['EMAIL'] },
  ]);
});

test('e-mail que já existe volta com a empresa dona e a situação da senha', async () => {
  for (const [UserStatus, isSenhaPendente] of [
    ['FORCE_CHANGE_PASSWORD', true],
    ['CONFIRMED', false],
  ]) {
    const UserAttributes = [sub, { Name: 'custom:empresaId', Value: 'emp-outra' }];
    const { acesso, enviados } = createAcesso(falhar('UsernameExistsException'), async () => ({ UserStatus, UserAttributes }));
    const esperado = { usuarioId: 'usu-lia', empresaId: 'emp-outra', isNovo: false, isSenhaPendente };
    assert.deepEqual(await acesso.createAcesso(pedido), esperado);
    assert.deepEqual(enviados[1], comum);
  }
});

test('login sem empresa volta sem dona, para não entrar em nenhuma equipe', async () => {
  const { acesso } = createAcesso(falhar('UsernameExistsException'), async () => ({ UserStatus: 'CONFIRMED', UserAttributes: [sub] }));
  assert.deepEqual(await acesso.createAcesso(pedido), {
    usuarioId: 'usu-lia',
    empresaId: null,
    isNovo: false,
    isSenhaPendente: false,
  });
});

test('separa e-mail recusado de falha do Cognito', async () => {
  assert.equal(await createAcesso(falhar('InvalidParameterException')).acesso.createAcesso(pedido), 'email_recusado');
  await assert.rejects(createAcesso(falhar('InternalErrorException')).acesso.createAcesso(pedido), { name: 'InternalErrorException' });
  await assert.rejects(createAcesso(async () => ({ User: {} })).acesso.createAcesso(pedido), /não devolveu sub/);
});
