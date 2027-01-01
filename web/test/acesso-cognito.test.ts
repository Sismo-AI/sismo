import { confirmSignIn, fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { sessionStorage as armazenamentoDaAba } from 'aws-amplify/utils';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAcessoCognito } from '../src/acesso/create-acesso-cognito.ts';

vi.mock('aws-amplify/auth');

const acesso = createAcessoCognito({ userPoolId: 'us-east-1_exemplo', clientId: 'cliente-de-exemplo' });
const createErro = (name: string) => Object.assign(new Error(name), { name });

test('a sessão fica só na aba', () => {
  const setArmazenamento = vi.spyOn(cognitoUserPoolsTokenProvider, 'setKeyValueStorage');
  createAcessoCognito({ userPoolId: 'us-east-1_exemplo', clientId: 'cliente-de-exemplo' });
  expect(setArmazenamento.mock.lastCall?.[0]).toBe(armazenamentoDaAba);
});

beforeEach(() => {
  for (const simulado of [confirmSignIn, fetchAuthSession, signIn, signOut]) vi.mocked(simulado).mockReset();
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

const tokens = { idToken: { toString: () => 'id-token', payload: {} }, accessToken: { toString: () => 'access-token', payload: {} } };

test('sair vale na hora, mesmo com o Cognito demorando', async () => {
  vi.mocked(fetchAuthSession).mockResolvedValue({ tokens });
  const pendente = Promise.withResolvers<void>();
  vi.mocked(signOut).mockReturnValue(pendente.promise);
  const saida = acesso.endSessao();
  expect(await acesso.hasSessao()).toBe(false);
  expect(await createAcessoCognito({ userPoolId: 'us-east-1_exemplo', clientId: 'cliente-de-exemplo' }).hasSessao()).toBe(false);
  pendente.resolve();
  await saida;
});

test('o novo login espera a saída anterior terminar', async () => {
  const pendente = Promise.withResolvers<void>();
  vi.mocked(signOut).mockReturnValue(pendente.promise);
  vi.mocked(signIn).mockResolvedValue({ isSignedIn: true, nextStep: { signInStep: 'DONE' } });
  vi.mocked(fetchAuthSession).mockResolvedValue({ tokens });
  const saida = acesso.endSessao();
  const entrada = acesso.startSessao('bia@fabrica.exemplo', 'Senha-123');
  await Promise.resolve();
  expect(signIn).not.toHaveBeenCalled();
  pendente.resolve();
  await saida;
  expect(await entrada).toBe('dentro');
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(await acesso.getToken()).toBe('id-token');
});
