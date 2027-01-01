import { afterEach, expect, test, vi } from 'vitest';
import { createClienteApi } from '../src/api/create-cliente-api.ts';
import { PRAZO_API_MS, readConfiguracao } from '../src/configuracao.ts';
import { CENARIOS, createClienteSimulado } from '../src/simulado/create-cliente-simulado.ts';
import { createValidador } from './load-contratos.ts';

afterEach(() => void vi.useRealTimers());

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

test('renovação do token que não responde também tem prazo', async () => {
  vi.useFakeTimers();
  const api = createClienteApi({
    apiUrl: 'https://api.exemplo',
    getToken: () => new Promise(() => undefined),
    fetch: vi.fn<typeof fetch>(),
  });
  const resposta = api.getPainel();
  await vi.advanceTimersByTimeAsync(PRAZO_API_MS);
  expect(await resposta).toEqual({ erro: 'indisponivel' });
});

const leitura = { estado: 'indisponivel' };
test.each([
  ['formato antigo', { maquinaId: 'maq-m204', leitura }],
  ['máquina sem nome', { maquinas: [{ maquinaId: 'maq-m204', leitura }] }],
  [
    'medida sem valor',
    { maquinas: [{ maquinaId: 'maq-m204', nome: 'Motor', leitura: { estado: 'disponivel', dados: { normal: true } } }] },
  ],
  [
    'chamado sem identificador',
    { maquinas: [{ maquinaId: 'maq-m204', nome: 'Motor', leitura, chamado: { estado: 'disponivel', dados: {} } }] },
  ],
  ['nada', null],
])('painel com %s vira indisponível', async (_, corpo) => {
  expect(await createApi(async () => Response.json(corpo)).api.getPainel()).toEqual({ erro: 'indisponivel' });
});

test('papel desconhecido não vira conta', async () => {
  const conta = { nome: 'Ana', email: 'ana@fabrica.exemplo', papel: 'dono' };
  expect(await createApi(async () => Response.json(conta)).api.getConta()).toEqual({ erro: 'indisponivel' });
});

test.each(CENARIOS.filter((cenario) => cenario !== 'api-fora'))(
  'cenário simulado %s segue o que a api manda e o contrato',
  async (cenario) => {
    const simulado = await createClienteSimulado(
      async () => null,
      () => cenario,
    ).getPainel();
    if (!('dados' in simulado)) throw new Error('O cenário deveria ter dados.');
    expect(await createApi(async () => Response.json(simulado.dados)).api.getPainel()).toEqual(simulado);
    const isValido = createValidador();
    const leituras = simulado.dados.maquinas.flatMap((maquina) => [
      ...(maquina.leitura.estado === 'disponivel' ? [maquina.leitura.dados] : []),
      ...(maquina.ultimaHora?.estado === 'disponivel' ? maquina.ultimaHora.dados : []),
    ]);
    expect(leituras.filter((item) => !isValido('leitura', item))).toEqual([]);
  },
);
