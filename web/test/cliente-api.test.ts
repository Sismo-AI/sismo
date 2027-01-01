import { expect, test, vi } from 'vitest';
import { createClienteApi } from '../src/api/create-cliente-api.ts';
import { readConfiguracao } from '../src/configuracao.ts';

const createApi = (resposta: () => Promise<Response>, token: string | null = 'token-de-teste') => {
  const buscar = vi.fn<typeof fetch>(resposta);
  return { buscar, api: createClienteApi({ apiUrl: 'https://api.exemplo', getToken: async () => token, fetch: buscar }) };
};

test('manda o token e devolve os dados', async () => {
  const conta = { nome: 'Ana', email: 'ana@fabrica.exemplo', papel: 'comum' };
  const { api, buscar } = createApi(async () => Response.json(conta));
  expect(await api.getConta()).toEqual({ dados: conta });
  const [url, opcoes] = buscar.mock.calls[0] ?? [];
  expect(url).toBe('https://api.exemplo/conta');
  expect(opcoes?.headers).toEqual({ Authorization: 'Bearer token-de-teste' });
});

test('sem token não chama a api', async () => {
  const { api, buscar } = createApi(async () => Response.json({}), null);
  expect(await api.getPainel()).toEqual({ erro: 'sessao_encerrada' });
  expect(buscar).not.toHaveBeenCalled();
});

test.each([
  [401, 'sessao_encerrada'],
  [403, 'sem_acesso'],
  [404, 'nao_encontrado'],
  [500, 'indisponivel'],
])('resposta %i vira %s', async (status, erro) => {
  expect(await createApi(async () => new Response('{}', { status })).api.getPainel()).toEqual({ erro });
});

test('rede caída e resposta quebrada viram indisponível', async () => {
  expect(await createApi(() => Promise.reject(new TypeError('sem rede'))).api.getPainel()).toEqual({ erro: 'indisponivel' });
  expect(await createApi(async () => new Response('<html>')).api.getPainel()).toEqual({ erro: 'indisponivel' });
});

test('a configuração só vale completa', () => {
  const completa = { VITE_API_URL: 'https://api.exemplo/', VITE_COGNITO_USER_POOL_ID: 'grupo', VITE_COGNITO_CLIENT_ID: 'cliente' };
  expect(readConfiguracao(completa)).toEqual({ apiUrl: 'https://api.exemplo', userPoolId: 'grupo', clientId: 'cliente' });
  expect(readConfiguracao({ ...completa, VITE_API_URL: undefined })).toBeNull();
});
