import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { App } from '../src/app.tsx';
import type { ClienteApi } from '../src/tipos.ts';
import { createServicos, expectAcessivel } from './apoio.ts';

async function entrar(email: string, senha = 'Senha-123') {
  await userEvent.type(await screen.findByLabelText('E-mail'), email);
  await userEvent.type(screen.getByLabelText('Senha'), `${senha}{Enter}`);
}

const listTelas = async () =>
  within(await screen.findByRole('navigation'))
    .getAllByRole('link')
    .map((link) => link.textContent);

test('a faixa de demonstração aparece antes e depois do login', async () => {
  render(<App {...createServicos()} />);
  expect(screen.getByText('Demonstração: dados fictícios e USDC de teste')).toBeTruthy();
  await entrar('ana@fabrica.exemplo');
  await screen.findByRole('navigation');
  expect(screen.getByText('Demonstração: dados fictícios e USDC de teste')).toBeTruthy();
});

test('administrador vê a Equipe no menu', async () => {
  render(<App {...createServicos()} />);
  await entrar('ana@fabrica.exemplo');
  expect(await listTelas()).toEqual(['Painel', 'Chamado', 'Aprovações', 'Limites', 'Equipe']);
});

test('conta comum não vê a Equipe nem abre pelo endereço', async () => {
  history.replaceState(null, '', '/equipe');
  render(<App {...createServicos()} />);
  await entrar('bia@fabrica.exemplo');
  expect(await listTelas()).toEqual(['Painel', 'Chamado', 'Aprovações', 'Limites']);
  expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeTruthy();
});

test('senha errada avisa e mantém a pessoa no login', async () => {
  render(<App {...createServicos()} />);
  await entrar('ana@fabrica.exemplo', 'errada');
  expect((await screen.findByRole('alert')).textContent).toContain('E-mail ou senha incorretos');
  expect(screen.queryByRole('navigation')).toBeNull();
});

test('primeiro acesso pede a própria senha antes de abrir o painel', async () => {
  const { container } = render(<App {...createServicos()} />);
  await entrar('nova@fabrica.exemplo');
  const titulo = await screen.findByRole('heading', { name: 'Crie sua senha' });
  expect(document.activeElement).toBe(titulo);
  await expectAcessivel(container);

  await userEvent.type(screen.getByLabelText('Nova senha'), 'Minha-senha-1');
  await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'outra{Enter}');
  expect(screen.getByRole('alert').textContent).toBe('As duas senhas precisam ser iguais.');

  await userEvent.clear(screen.getByLabelText('Repita a nova senha'));
  await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'Minha-senha-1{Enter}');
  expect(await screen.findByRole('navigation')).toBeTruthy();
});

test('prazo vencido ao criar a senha volta para o login com a explicação', async () => {
  const { acesso, api } = createServicos();
  render(<App acesso={{ ...acesso, defineSenha: async () => 'prazo_vencido' }} api={api} />);
  await entrar('nova@fabrica.exemplo');
  await userEvent.type(await screen.findByLabelText('Nova senha'), 'Minha-senha-1');
  await userEvent.type(screen.getByLabelText('Repita a nova senha'), 'Minha-senha-1{Enter}');
  expect((await screen.findByRole('status')).textContent).toContain('O tempo para criar a senha acabou');
  expect(screen.getByLabelText('E-mail')).toBeTruthy();
});

test('sessão encerrada no painel volta para o login e apaga a sessão', async () => {
  const { acesso, api } = createServicos('normal', { getPainel: async () => ({ erro: 'sessao_encerrada' }) });
  render(<App acesso={acesso} api={api} />);
  await entrar('ana@fabrica.exemplo');
  expect(await screen.findByText('Sua sessão terminou. Entre de novo para continuar.')).toBeTruthy();
  expect(await acesso.hasSessao()).toBe(false);
});

test('conta sem acesso vê a explicação, sem menu', async () => {
  render(<App {...createServicos('normal', { getConta: async () => ({ erro: 'sem_acesso' }) })} />);
  await entrar('ana@fabrica.exemplo');
  expect(await screen.findByRole('heading', { name: 'Sem acesso' })).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
});

test('api fora do ar ao abrir deixa tentar de novo', async () => {
  const servicos = createServicos();
  const getConta = vi.fn<ClienteApi['getConta']>(servicos.api.getConta).mockResolvedValueOnce({ erro: 'indisponivel' });
  render(<App acesso={servicos.acesso} api={{ ...servicos.api, getConta }} />);
  await entrar('ana@fabrica.exemplo');
  await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
  expect(await screen.findByRole('navigation')).toBeTruthy();
});

test('sair volta para o login', async () => {
  const { container } = render(<App {...createServicos()} />);
  await entrar('ana@fabrica.exemplo');
  await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));
  expect(await screen.findByLabelText('E-mail')).toBeTruthy();
  await expectAcessivel(container);
});

test.each([
  ['/chamados/cha-1042', 'Motor M-204'],
  ['/aprovacoes', 'Aprovações'],
])('o link do e-mail para %s abre a tela certa depois do login', async (rota, titulo) => {
  history.replaceState(null, '', rota);
  render(<App {...createServicos('alerta')} />);
  await entrar('ana@fabrica.exemplo');
  expect(await screen.findByRole('heading', { level: 1, name: titulo })).toBeTruthy();
  expect(location.pathname).toBe(rota);
  history.replaceState(null, '', '/');
});
