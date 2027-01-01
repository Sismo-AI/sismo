import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TelaPainel } from '../src/painel/tela-painel.tsx';
import type { Cenario } from '../src/simulado/create-cliente-simulado.ts';
import type { ClienteApi, MaquinaPainel } from '../src/tipos.ts';
import { createServicos, expectAcessivel, setVisibilidade } from './apoio.ts';

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2027-01-01T15:00:00Z') }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const avancar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function abrir(cenario: Cenario, trocas: Partial<ClienteApi> = {}) {
  const { api } = createServicos(cenario, trocas);
  const getPainel = vi.fn(api.getPainel);
  const tela = render(
    <MemoryRouter>
      <TelaPainel api={{ ...api, getPainel }} menu={null} onSessaoEncerrada={() => undefined} />
    </MemoryRouter>,
  );
  await avancar(0);
  return { getPainel, ...tela };
}

test('mostra a vibração, o limite, a última hora e a falta de chamado', async () => {
  const { container } = await abrir('uma-maquina');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Motor M-204');
  expect(screen.queryByRole('heading', { name: 'Máquinas' })).toBeNull();
  expect(screen.getByText('2,2')).toBeTruthy();
  expect(screen.getByText('Limite normal: 4,5 mm/s')).toBeTruthy();
  expect(screen.getByText('Medido às 12:00')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Normal');
  expect(screen.getByRole('img', { name: /das 11:05 às 12:00: de 2,1 para 2,2 mm\/s, com pico de 2,3/ })).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Nenhum chamado aberto' })).toBeTruthy();
  vi.useRealTimers();
  await expectAcessivel(container);
});

test('alerta mostra ícone e texto, e leva ao chamado aberto', async () => {
  await abrir('alerta');
  const situacao = screen.getByRole('status');
  expect(situacao.textContent).toContain('Alerta');
  expect(situacao.querySelector('svg')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ver chamado' }).getAttribute('href')).toBe('/chamados/cha-1042');
});

test('sem chamado aberto atualiza a cada 10 segundos', async () => {
  const { getPainel } = await abrir('normal');
  await avancar(9_999);
  expect(getPainel).toHaveBeenCalledTimes(1);
  await avancar(1);
  expect(getPainel).toHaveBeenCalledTimes(2);
});

test('com chamado aberto atualiza a cada 3 segundos', async () => {
  const { getPainel } = await abrir('alerta');
  await avancar(3_000);
  expect(getPainel).toHaveBeenCalledTimes(2);
});

test('aba escondida para de atualizar e volta na hora ao aparecer', async () => {
  const { getPainel } = await abrir('alerta');
  setVisibilidade('hidden');
  await avancar(60_000);
  expect(getPainel).toHaveBeenCalledTimes(1);
  setVisibilidade('visible');
  await avancar(0);
  expect(getPainel).toHaveBeenCalledTimes(2);
  await avancar(3_000);
  expect(getPainel).toHaveBeenCalledTimes(3);
});

test('aba escondida durante uma busca não agenda a próxima', async () => {
  const { api } = createServicos('alerta');
  const getPainel = async () => {
    await new Promise((pronto) => setTimeout(pronto, 500));
    return api.getPainel();
  };
  const tela = await abrir('alerta', { getPainel });
  setVisibilidade('hidden');
  await avancar(60_000);
  expect(tela.getPainel).toHaveBeenCalledTimes(1);
});

test('sair da tela para de atualizar', async () => {
  const { getPainel, unmount } = await abrir('alerta');
  unmount();
  await avancar(60_000);
  expect(getPainel).toHaveBeenCalledTimes(1);
});

test('sensor fora do ar mostra o erro só na parte dele', async () => {
  await abrir('sensor-fora');
  expect(screen.getByRole('status').textContent).toContain('Sensor sem resposta');
  expect(screen.getByText('Não conseguimos buscar o histórico do sensor agora.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Nenhum chamado aberto' })).toBeTruthy();
});

test('enquanto a api não manda a última hora e o chamado, a tela diz que não sabe', async () => {
  const { api } = createServicos('uma-maquina');
  const semNovidades = ({ maquinaId, nome, leitura }: MaquinaPainel): MaquinaPainel => ({ maquinaId, nome, leitura });
  const getPainel: ClienteApi['getPainel'] = async () => {
    const resposta = await api.getPainel();
    return 'dados' in resposta ? { dados: { maquinas: resposta.dados.maquinas.map(semNovidades) } } : resposta;
  };
  await abrir('uma-maquina', { getPainel });
  expect(screen.getByText('2,2')).toBeTruthy();
  expect(screen.getByText('Não conseguimos buscar o histórico do sensor agora.')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Chamado indisponível' })).toBeTruthy();
});

const listBotoes = () =>
  within(screen.getByRole('region', { name: 'Máquinas' }))
    .getAllByRole('button')
    .map((botao) => [botao.textContent, botao.getAttribute('aria-pressed')]);

test('com várias máquinas, a que está em alerta vem primeiro e já aberta', async () => {
  const { container } = await abrir('alerta');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Motor M-204');
  expect(listBotoes()).toEqual([
    ['Motor M-204 Alerta 7,8 mm/s', 'true'],
    ['Bomba B-110 Normal 2,2 mm/s', 'false'],
    ['Compressor C-305 Normal 2,2 mm/s', 'false'],
  ]);
  vi.useRealTimers();
  await expectAcessivel(container);
});

test('a máquina escolhida continua aberta depois de atualizar', async () => {
  const { getPainel } = await abrir('alerta');
  fireEvent.click(screen.getByRole('button', { name: /Bomba B-110/ }));
  expect(screen.getByRole('heading', { name: 'Nenhum chamado aberto' })).toBeTruthy();
  await avancar(3_000);
  expect(getPainel).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Bomba B-110');
});

test('sensor de uma máquina fora do ar não esconde as outras', async () => {
  await abrir('sensor-fora');
  expect(listBotoes().map(([texto]) => texto)).toEqual([
    'Motor M-204 Sensor sem resposta ',
    'Bomba B-110 Normal 2,2 mm/s',
    'Compressor C-305 Normal 2,2 mm/s',
  ]);
});

test('empresa sem máquina vê a explicação', async () => {
  await abrir('sem-maquina');
  expect(screen.getByRole('status').textContent).toContain('Nenhuma máquina');
});

test('sem leituras ainda mostra o aviso no lugar do gráfico', async () => {
  await abrir('vazio');
  fireEvent.click(screen.getByRole('button', { name: /Motor M-204/ }));
  expect(screen.getByText('Sem leituras ainda')).toBeTruthy();
});

test('api que cai mantém os últimos dados com a hora deles e se recupera sozinha', async () => {
  const { api } = createServicos('normal');
  const getPainel = vi.fn(api.getPainel);
  await abrir('normal', { getPainel });
  getPainel.mockResolvedValueOnce({ erro: 'indisponivel' });
  await avancar(10_000);
  expect(screen.getByRole('status').textContent).toContain('Sem conexão');
  expect(screen.getByText('2,2')).toBeTruthy();
  expect(screen.getByText('Estes dados são das 12:00.')).toBeTruthy();
  await avancar(10_000);
  expect(screen.getByRole('status').textContent).toContain('Normal');
});

test.each([
  ['nao_encontrado', 'Sem conexão'],
  ['sem_acesso', 'Sem acesso'],
] as const)('erro %s explica o motivo', async (erro, nome) => {
  await abrir('normal', { getPainel: async () => ({ erro }) });
  expect(screen.getByRole('status').textContent).toContain(nome);
});

test('leitura de outro dia mostra a data, para não parecer atual', async () => {
  const { api } = createServicos('uma-maquina');
  const resposta = await api.getPainel();
  await abrir('uma-maquina', { getPainel: async () => resposta });
  vi.setSystemTime(new Date('2027-01-03T15:00:00Z'));
  await avancar(10_000);
  expect(screen.getByText('Medido em 01/01 às 12:00')).toBeTruthy();
});
