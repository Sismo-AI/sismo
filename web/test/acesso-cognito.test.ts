import { confirmSignIn, fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAcessoCognito } from '../src/acesso/create-acesso-cognito.ts';

vi.mock('aws-amplify/auth');

const acesso = createAcessoCognito({ userPoolId: 'us-east-1_exemplo', clientId: 'cliente-de-exemplo' });
const createErro = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(signOut).mockResolvedValue(undefined);
});

test.each([
  ['CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED', 'nova_senha'],
  ['CONFIRM_SIGN_UP', 'bloqueada'],
  ['RESET_PASSWORD', 'bloqueada'],
  ['CONFIRM_SIGN_IN_WITH_TOTP_CODE', 'indisponivel'],
])('etapa %s do Cognito vira %s', async (signInStep, esperado) => {
  vi.mocked(signIn).mockResolvedValue({ isSignedIn: false, nextStep: { signInStep } } as Awaited<ReturnType<typeof signIn>>);
  expect(await acesso.startSessao('ana@fabrica.exemplo', 'Senha-123')).toBe(esperado);
});

test('login completo entra', async () => {
  vi.mocked(signIn).mockResolvedValue({ isSignedIn: true, nextStep: { signInStep: 'DONE' } });
  expect(await acesso.startSessao('ana@fabrica.exemplo', 'Senha-123')).toBe('dentro');
});

test.each([
  ['NotAuthorizedException', 'recusada'],
  ['UserNotFoundException', 'recusada'],
  ['NetworkError', 'indisponivel'],
])('erro %s no login vira %s', async (nome, esperado) => {
  vi.mocked(signIn).mockRejectedValue(createErro(nome));
  expect(await acesso.startSessao('ana@fabrica.exemplo', 'Senha-123')).toBe(esperado);
});

test.each([
  ['InvalidPasswordException', 'senha_fraca'],
  ['NotAuthorizedException', 'prazo_vencido'],
  ['SignInException', 'prazo_vencido'],
  ['NetworkError', 'indisponivel'],
])('erro %s ao criar a senha vira %s', async (nome, esperado) => {
  vi.mocked(confirmSignIn).mockRejectedValue(createErro(nome));
  expect(await acesso.defineSenha('Senha-123')).toBe(esperado);
});

test('usa o ID token, que traz a empresa', async () => {
  vi.mocked(fetchAuthSession).mockResolvedValue({
    tokens: { idToken: { toString: () => 'id-token', payload: {} }, accessToken: { toString: () => 'access-token', payload: {} } },
  });
  expect(await acesso.getToken()).toBe('id-token');
});

test('sem sessão pede login, mas rede caída não derruba quem já entrou', async () => {
  vi.mocked(fetchAuthSession).mockResolvedValueOnce({});
  expect(await acesso.hasSessao()).toBe(false);
  vi.mocked(fetchAuthSession).mockRejectedValueOnce(createErro('NetworkError'));
  expect(await acesso.hasSessao()).toBe(true);
});
