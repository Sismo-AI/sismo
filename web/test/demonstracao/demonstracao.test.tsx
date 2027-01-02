import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { App } from '../../src/app.tsx';
import { BarraDemonstracao } from '../../src/demonstracao/barra-demonstracao.tsx';
import type { ClienteApi, ResultadoComando, Resposta } from '../../src/tipos.ts';
import { createServicos, expectAcessivel } from '../apoio.ts';

async function abrirApp(email: string, trocas: Partial<ClienteApi> = {}) {
  history.replaceState(null, '', '/');
  const servicos = createServicos('normal', trocas);
  await servicos.acesso.startSessao(email, 'Senha-123');
  const tela = render(<App {...servicos} />);
  await screen.findByRole('navigation');
  return tela;
}

async function abrirBarra(trocas: Partial<ClienteApi> = {}) {
  const { acesso, api } = createServicos('normal', trocas);
  await acesso.startSessao('davi@sismo.exemplo', 'Senha-123');
  const onSessaoEncerrada = vi.fn();
  render(<BarraDemonstracao api={api} onSessaoEncerrada={onSessaoEncerrada} />);
  return { onSessaoEncerrada };
}

const findBarra = async () => within(await screen.findByRole('region', { name: 'Demonstração' }));

test.each(['ana@fabrica.exemplo', 'bia@fabrica.exemplo'])('%s não vê a barra nem consulta a demonstração', async (email) => {
  const getDemonstracao = vi.fn<ClienteApi['getDemonstracao']>();
  await abrirApp(email, { getDemonstracao });
  expect(screen.queryByRole('region', { name: 'Demonstração' })).toBeNull();
  expect(getDemonstracao).not.toHaveBeenCalled();
});

test('o desenvolvedor vê os três cenários e os dois comandos, sem ganhar a tela Equipe', async () => {
  const { container } = await abrirApp('davi@sismo.exemplo');
  const barra = await findBarra();
  expect(barra.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([
    'Reparo concluído',
    'Compra bloqueada',
    'Confirmação perdida',
    'Simular falha',
    'Normalizar máquina',
  ]);
  expect(screen.queryByRole('link', { name: 'Equipe' })).toBeNull();
  await expectAcessivel(container);
});

test('com a demonstração desligada na api, a barra não aparece', async () => {
  const getDemonstracao = vi.fn<ClienteApi['getDemonstracao']>(async () => ({ erro: 'nao_encontrado' }));
  await abrirBarra({ getDemonstracao });
  expect(getDemonstracao).toHaveBeenCalled();
  await act(async () => undefined);
  expect(screen.queryByRole('region')).toBeNull();
});

test('o cenário só aparece escolhido depois que a api confirma', async () => {
  let responder: (resposta: Awaited<ReturnType<ClienteApi['changeCenario']>>) => void = () => undefined;
  const changeCenario = vi.fn<ClienteApi['changeCenario']>(() => new Promise((resolve) => (responder = resolve)));
  await abrirBarra({ changeCenario });
  const botao = (await findBarra()).getByRole('button', { name: 'Compra bloqueada' });
  await userEvent.click(botao);
  expect(botao.getAttribute('aria-pressed')).toBe('false');
  await userEvent.click(botao);
  expect(changeCenario).toHaveBeenCalledTimes(1);
  responder({ dados: { cenario: 'compra_bloqueada' } });
  await vi.waitFor(() => expect(botao.getAttribute('aria-pressed')).toBe('true'));
  expect(screen.getByRole('status').textContent).toContain('vale para as próximas ofertas');
});

test('simular a falha pelo teclado diz o resultado', async () => {
  await abrirBarra();
  (await findBarra()).getByRole('button', { name: 'Simular falha' }).focus();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByText(/^Falha simulada/)).toBeTruthy();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByText(/já estava em falha/)).toBeTruthy();
});

test.each<[string, Resposta<ResultadoComando>, string]>([
  ['o agente não foi avisado', { erro: 'recusado', mensagem: 'O agente não foi avisado.' }, 'O agente não foi avisado.'],
  ['não houve resposta', { erro: 'indisponivel' }, 'Não tivemos resposta. Pode repetir: a mesma ação não abre outro chamado.'],
  ['o acesso acabou', { erro: 'sem_acesso' }, 'A demonstração não está liberada.'],
])('quando %s, a barra avisa', async (_, resposta, texto) => {
  await abrirBarra({ runComando: async () => resposta });
  await userEvent.click((await findBarra()).getByRole('button', { name: 'Simular falha' }));
  expect(await screen.findByText(texto)).toBeTruthy();
});

test('sessão encerrada volta para o login', async () => {
  const { onSessaoEncerrada } = await abrirBarra({ runComando: async () => ({ erro: 'sessao_encerrada' }) });
  await userEvent.click((await findBarra()).getByRole('button', { name: 'Normalizar máquina' }));
  await vi.waitFor(() => expect(onSessaoEncerrada).toHaveBeenCalled());
});

test('troca sem resposta não deixa o cenário antigo marcado', async () => {
  const changeCenario = vi
    .fn<ClienteApi['changeCenario']>()
    .mockResolvedValueOnce({ dados: { cenario: 'reparo_concluido' } })
    .mockResolvedValueOnce({ erro: 'indisponivel' });
  await abrirBarra({ changeCenario });
  const barra = await findBarra();
  await userEvent.click(barra.getByRole('button', { name: 'Reparo concluído' }));
  await vi.waitFor(() => expect(barra.queryAllByRole('button', { pressed: true })).toHaveLength(1));
  await userEvent.click(barra.getByRole('button', { name: 'Compra bloqueada' }));
  expect(await barra.findByText('Não sabemos se o cenário mudou. Escolha de novo.')).toBeTruthy();
  expect(barra.queryAllByRole('button', { pressed: true })).toEqual([]);
  expect(barra.getByText(/um administrador precisa criar limites novos/)).toBeTruthy();
});

test('máquina normalizada sem avisar o agente pede para repetir', async () => {
  await abrirBarra({ runComando: async () => ({ dados: { resultado: 'normalizada', agenteAvisado: false } }) });
  await userEvent.click((await findBarra()).getByRole('button', { name: 'Normalizar máquina' }));
  expect(await screen.findByText(/o agente não foi avisado/)).toBeTruthy();
});

test('sem conseguir conferir a demonstração, a pessoa pode tentar de novo', async () => {
  const getDemonstracao = vi
    .fn<ClienteApi['getDemonstracao']>()
    .mockResolvedValueOnce({ erro: 'indisponivel' })
    .mockResolvedValue({ dados: { maquinaNome: 'Motor M-204' } });
  await abrirBarra({ getDemonstracao });
  await userEvent.click(await screen.findByRole('button', { name: 'Conferir de novo' }));
  expect(await screen.findByRole('button', { name: 'Simular falha' })).toBeTruthy();
});
