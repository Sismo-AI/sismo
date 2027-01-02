import { afterEach, expect, test, vi } from 'vitest';
import { createClienteApi } from '../src/api/create-cliente-api.ts';
import { PRAZO_ACAO_MS, PRAZO_API_MS, readConfiguracao } from '../src/configuracao.ts';
import { CENARIOS, createClienteSimulado } from '../src/simulado/create-cliente-simulado.ts';
import type { ClienteApi, Resposta } from '../src/tipos.ts';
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

test('envia a decisão por POST, só com o que a pessoa escolheu', async () => {
  const resultado = { estado: 'aprovada', compra: 'concluida', agenteAvisado: true };
  const { api, buscar } = createApi(async () => Response.json(resultado));
  expect(await api.decideAprovacao('apr-0001', { decisao: 'aprovar' })).toEqual({ dados: resultado });
  const [url, opcoes] = buscar.mock.calls[0] ?? [];
  expect(url).toBe('https://api.exemplo/aprovacoes/apr-0001/decisao');
  expect([opcoes?.method, opcoes?.body]).toEqual(['POST', '{"decisao":"aprovar"}']);
});

test.each([400, 409])('recusa %i traz a mensagem da api', async (status) => {
  const { api } = createApi(async () => Response.json({ erro: 'codigo', mensagem: 'Explicação.' }, { status }));
  expect(await api.requestAgain('apr-0001')).toEqual({ erro: 'recusado', mensagem: 'Explicação.' });
});

test('limites e aprovações simulados passam pela mesma validação da api', async () => {
  const simulado = createClienteSimulado(
    async () => null,
    () => 'normal',
  );
  const buscas: ((api: ClienteApi) => Promise<Resposta<unknown>>)[] = [
    (api) => api.getLimites('maq-m204'),
    (api) => api.getLimites('maq-b110'),
    (api) => api.listFornecedores(),
    (api) => api.listAprovacoes(),
  ];
  for (const buscarEm of buscas) {
    const resposta = await buscarEm(simulado);
    if (!('dados' in resposta)) throw new Error('O cenário deveria ter dados.');
    expect(await buscarEm(createApi(async () => Response.json(resposta.dados)).api)).toEqual(resposta);
  }
});

test('aprovação com situação desconhecida vira indisponível', async () => {
  const { api } = createApi(async () => Response.json({ agora: '2027-01-01T12:00:00Z', aprovacoes: [{ estado: 'outra' }] }));
  expect(await api.listAprovacoes()).toEqual({ erro: 'indisponivel' });
});

test('a decisão espera mais que uma consulta', async () => {
  vi.useFakeTimers();
  const { api } = createApi(() => new Promise(() => undefined));
  const terminou = vi.fn();
  const decisao = api.decideAprovacao('apr-0001', { decisao: 'aprovar' }).finally(terminou);
  await vi.advanceTimersByTimeAsync(PRAZO_ACAO_MS - 1);
  expect(terminou).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(await decisao).toEqual({ erro: 'indisponivel' });
  expect(PRAZO_ACAO_MS).toBe(28_000);
});

test('o chamado simulado passa na conferência, e uma transação inválida não vira link', async () => {
  const simulado = createClienteSimulado(
    async () => 'ana@fabrica.exemplo',
    () => 'normal',
  );
  const resposta = await simulado.getChamado('cha-1042');
  if ('erro' in resposta || resposta.dados.compras.estado !== 'disponivel') throw new Error('simulado sem compras');
  const { dados } = resposta;
  const { api, buscar } = createApi(async () => Response.json(dados));
  expect(await api.getChamado('cha/1042')).toEqual({ dados });
  expect(buscar.mock.calls[0]?.[0]).toBe('https://api.exemplo/chamados/cha%2F1042');

  const compras = { estado: 'disponivel', dados: resposta.dados.compras.dados.map((compra) => ({ ...compra, txHash: 'javascript:1' })) };
  expect(await createApi(async () => Response.json({ ...dados, compras })).api.getChamado('cha-1042')).toEqual({ erro: 'indisponivel' });
});

test('a lista de chamados simulada passa na conferência', async () => {
  const resposta = await createClienteSimulado(
    async () => 'ana@fabrica.exemplo',
    () => 'normal',
  ).listChamados();
  if ('erro' in resposta) throw new Error(resposta.erro);
  expect(await createApi(async () => Response.json(resposta.dados)).api.listChamados()).toEqual(resposta);
});

test('os comandos da demonstração vão no formato esperado, e resposta estranha não vira sucesso', async () => {
  const { api, buscar } = createApi(async () => Response.json({ resultado: 'alerta_enviado', chamadoId: 'cha-0001' }));
  expect(await api.runComando('simular_falha')).toMatchObject({ dados: { resultado: 'alerta_enviado' } });
  expect(buscar.mock.calls[0]?.[0]).toBe('https://api.exemplo/demonstracao/maquina');
  expect(buscar.mock.calls[0]?.[1]?.body).toBe('{"acao":"simular_falha"}');
  expect(await api.changeCenario('compra_bloqueada')).toEqual({ erro: 'indisponivel' });
  expect(buscar.mock.calls[1]?.[1]?.body).toBe('{"cenario":"compra_bloqueada"}');
});

test('a conversa usa a rota do chamado e envia só o identificador e o texto', async () => {
  const mensagem = { mensagemId: 'msg-1', autorNome: 'Ana', texto: 'Oi', criadaEm: '2026-12-29T12:10:00.000Z', estado: 'processando' };
  const { api, buscar } = createApi(async () => Response.json({ mensagem, mensagens: [mensagem] }));
  expect(await api.sendMensagem('cha-0001', { mensagemId: 'msg-1', texto: 'Oi' })).toMatchObject({ dados: { mensagem } });
  expect(buscar.mock.calls[0]?.[0]).toBe('https://api.exemplo/chamados/cha-0001/mensagens');
  expect(buscar.mock.calls[0]?.[1]?.body).toBe('{"mensagemId":"msg-1","texto":"Oi"}');
  expect(await api.listMensagens('cha-0001')).toMatchObject({ dados: { mensagens: [mensagem] } });
  const semTexto = createApi(async () => Response.json({ mensagens: [{ ...mensagem, estado: 'respondida' }] }));
  expect(await semTexto.api.listMensagens('cha-0001')).toEqual({ erro: 'indisponivel' });
});

test('a equipe usa as rotas certas, e papel de desenvolvedor na resposta não é aceito', async () => {
  const conta = { usuarioId: 'usu/bia', nome: 'Bia', email: 'bia@fabrica.exemplo', papel: 'administrador' } as const;
  const { api, buscar } = createApi(async () => Response.json({ conta }));
  expect(await api.changePapel('usu/bia', 'administrador')).toEqual({ dados: { conta } });
  await api.createConta({ nome: 'Bia', email: conta.email, papel: 'comum' });
  expect(buscar.mock.calls.map(([rota, pedido]) => [String(rota).split('/equipe')[1], pedido?.method, pedido?.body])).toEqual([
    ['/usu%2Fbia', 'PATCH', '{"papel":"administrador"}'],
    ['', 'POST', '{"nome":"Bia","email":"bia@fabrica.exemplo","papel":"comum"}'],
  ]);
  const estranha = createApi(async () => Response.json({ contas: [{ ...conta, papel: 'desenvolvedor' }] }));
  expect(await estranha.api.listEquipe()).toEqual({ erro: 'indisponivel' });
});
