import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FetchError } from 'aws-jwt-verify/error';
import { findDaEmpresa } from '../src/find-da-empresa.ts';
import { respondErro } from '../src/respond-erro.ts';
import { requireAdministrador } from '../src/require-acesso.ts';
import { createVerifyToken } from '../src/verify-token.ts';
import { createDependencias, loginComo, ORIGEM } from './create-dependencias.ts';
import { createToken, createVerificadorSemChave, verifyToken } from './create-tokens.ts';

const usarToken = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });
const ROTAS = ['/conta', '/painel', '/rota-que-nao-existe'];

for (const rota of ROTAS) {
  test(`sem token, ${rota} responde 401`, async () => {
    const resposta = await createDependencias().app.request(rota);
    assert.equal(resposta.status, 401);
    assert.equal((await resposta.json()).erro, 'token_invalido');
  });
}

const agora = Math.floor(Date.now() / 1000);
const recusados: Record<string, string> = {
  'assinado por outra chave': createToken({}, 'de_fora'),
  vencido: createToken({ iat: agora - 7200, exp: agora - 3600 }),
  'de outro aplicativo': createToken({ aud: 'outro-cliente' }),
  'de outro Cognito': createToken({ iss: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_outro0001' }),
  'de acesso, no lugar do ID token': createToken({ token_use: 'access', client_id: 'cliente-ficticio' }),
  'sem empresa': createToken({ 'custom:empresaId': undefined }),
  'com empresa fora do formato': createToken({ 'custom:empresaId': 'EMPRESA 1' }),
  'com o conteúdo trocado depois de assinar': createToken()
    .split('.')
    .map((parte, posicao) => (posicao === 1 ? createToken({ sub: 'usu-outra' }).split('.')[1] : parte))
    .join('.'),
  malformado: 'a.b.c',
};

for (const [caso, token] of Object.entries(recusados)) {
  test(`token ${caso} responde 401`, async () => {
    const resposta = await createDependencias().app.request('/conta', usarToken(token));
    assert.equal(resposta.status, 401);
  });
}

test('falha ao buscar as chaves do Cognito não é tratada como token inválido', async () => {
  const semCognito = { verify: () => Promise.reject(new FetchError('https://cognito.exemplo', new Error('fora do ar'))) };
  const { app, registros } = createDependencias({ verifyToken: createVerifyToken(semCognito) });
  const resposta = await app.request('/conta', loginComo('usu-ana'));
  assert.equal(resposta.status, 500);
  assert.deepEqual(await resposta.json(), { erro: 'erro_interno', mensagem: 'Algo deu errado. Tente de novo em instantes.' });
  assert.deepEqual(registros, [{ evento: 'erro_interno', rota: '/conta', tipo: 'FetchError' }]);
});

test('tokens seguidos com chave desconhecida respondem 401, sem registrar erro interno', async () => {
  const { app, registros } = createDependencias({ verifyToken: createVerifyToken(createVerificadorSemChave()) });
  for (const tentativa of [1, 2, 3]) {
    const resposta = await app.request('/conta', usarToken(createToken({}, 'de_fora', `falsa-${tentativa}`)));
    assert.equal(resposta.status, 401);
  }
  assert.deepEqual(registros, []);
});

test('a identidade vem do token', async () => {
  assert.deepEqual(await verifyToken(createToken()), { identidade: { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-ana' } });
});

test('a conta mostra só nome, e-mail e papel', async () => {
  const resposta = await createDependencias().app.request('/conta', loginComo('usu-bia'));
  assert.deepEqual(await resposta.json(), { nome: 'Bia', email: 'bia@exemplo.com', papel: 'comum' });
});

test('login válido sem conta na empresa responde 403', async () => {
  const { app } = createDependencias();
  for (const login of [loginComo('usu-desconhecido'), loginComo('usu-ana', 'emp-outra')]) {
    const resposta = await app.request('/conta', login);
    assert.equal(resposta.status, 403);
    assert.equal((await resposta.json()).erro, 'conta_sem_acesso');
  }
});

test('só o administrador passa, e mudar o papel vale na ação seguinte', async () => {
  const { app, contas } = createDependencias();
  app.post('/so-administrador', requireAdministrador, (contexto) => contexto.json({ feito: true }));
  const chamar = async (usuarioId: string) => (await app.request('/so-administrador', { method: 'POST', ...loginComo(usuarioId) })).status;
  assert.equal(await chamar('usu-ana'), 200);
  assert.equal(await chamar('usu-bia'), 403);
  assert.equal(await chamar('usu-dev'), 403);
  for (const conta of contas) if (conta.usuarioId === 'usu-ana') conta.papel = 'comum';
  assert.equal(await chamar('usu-ana'), 403);
});

test('pedir um recurso de outra empresa responde 404, igual a um que não existe', async () => {
  const { app } = createDependencias();
  const recursos = [
    { empresaId: 'emp-alimentos-ficticia', id: 'da-ana' },
    { empresaId: 'emp-outra', id: 'do-caio' },
  ];
  app.get('/recursos/:id', (contexto) => {
    const recurso = findDaEmpresa(
      recursos.find(({ id }) => id === contexto.req.param('id')),
      contexto.get('conta'),
    );
    return recurso ? contexto.json(recurso) : respondErro(contexto, 'nao_encontrado');
  });
  const pedir = (id: string) => app.request(`/recursos/${id}`, loginComo('usu-ana'));
  assert.equal((await pedir('da-ana')).status, 200);
  const [deOutra, inexistente] = [await pedir('do-caio'), await pedir('nenhum')];
  assert.equal(deOutra.status, 404);
  assert.deepEqual(await deOutra.json(), await inexistente.json());
  assert.equal((await app.request('/recursos/do-caio', loginComo('usu-caio', 'emp-outra'))).status, 200);
});

test('o navegador só aceita respostas para o endereço da tela', async () => {
  const { app } = createDependencias();
  const perguntar = (origem: string) =>
    app.request('/painel', { method: 'OPTIONS', headers: { Origin: origem, 'Access-Control-Request-Method': 'GET' } });
  assert.equal((await perguntar(ORIGEM)).headers.get('Access-Control-Allow-Origin'), ORIGEM);
  assert.notEqual((await perguntar('https://outro.exemplo')).headers.get('Access-Control-Allow-Origin'), 'https://outro.exemplo');
  assert.equal((await app.request('/conta', { headers: { Origin: ORIGEM } })).headers.get('Access-Control-Allow-Origin'), ORIGEM);
});
