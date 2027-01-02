import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { App } from '../../src/app.tsx';
import type { ClienteApi, ContaDaEquipe } from '../../src/tipos.ts';
import { createServicos, expectAcessivel } from '../apoio.ts';

const clicar = async (nome: string) => userEvent.click(await screen.findByRole('button', { name: nome }));
const getConta = (nome: string) => within(screen.getByRole('article', { name: nome }));
const ANA: ContaDaEquipe = { usuarioId: 'usu-ana', nome: 'Ana', email: 'ana@fabrica.exemplo', papel: 'administrador' };
const BIA: ContaDaEquipe = { usuarioId: 'usu-bia', nome: 'Bia', email: 'bia@fabrica.exemplo', papel: 'comum' };

async function abrir(trocas: Partial<ClienteApi> = {}, email = 'ana@fabrica.exemplo') {
  const servicos = createServicos('normal', trocas);
  const tela = render(<App {...servicos} />);
  await userEvent.type(await screen.findByLabelText('E-mail'), email);
  await userEvent.type(screen.getByLabelText('Senha'), 'Senha-123{Enter}');
  await screen.findByRole('navigation');
  return { ...tela, api: servicos.api };
}

async function preencher(nome: string, email: string) {
  await userEvent.type(await screen.findByLabelText('Nome'), nome);
  await userEvent.type(screen.getByLabelText('E-mail'), email);
}

beforeEach(() => history.replaceState(null, '', '/equipe'));

test('o administrador vê as contas da empresa, e a de desenvolvedor não aparece', async () => {
  const { container } = await abrir();
  await screen.findByRole('heading', { name: 'Contas da empresa' });
  expect(screen.getAllByRole('article').map((conta) => conta.getAttribute('aria-label'))).toEqual(['Ana', 'Bia', 'Nova']);
  expect(getConta('Ana').getByText('Administrador')).toBeTruthy();
  expect(getConta('Bia').getByText('Conta comum')).toBeTruthy();
  expect(container.textContent).not.toMatch(/desenvolvedor|Davi/i);
  await expectAcessivel(container);
});

test.each(['bia@fabrica.exemplo', 'davi@sismo.exemplo'])('%s não abre a tela nem pelo endereço', async (email) => {
  const listEquipe = vi.fn();
  await abrir({ listEquipe }, email);
  expect(await screen.findByRole('heading', { name: 'Página não encontrada' })).toBeTruthy();
  expect(listEquipe).not.toHaveBeenCalled();
});

test('cria a conta, avisa da senha temporária e limpa o formulário', async () => {
  await abrir();
  await preencher('Lia', 'Lia@Fabrica.exemplo');
  await userEvent.click(screen.getByLabelText(/Administrador/));
  await clicar('Criar conta');
  const aviso = await screen.findByText('Conta de Lia criada. Uma senha temporária foi enviada para lia@fabrica.exemplo.');
  expect(aviso.closest('[role=status]')).toBeTruthy();
  await waitFor(() => expect(getConta('Lia').getByText('Administrador')).toBeTruthy());
  expect(screen.getByLabelText<HTMLInputElement>('Nome').value).toBe('');
  expect(screen.getByLabelText<HTMLInputElement>(/Administrador/).checked).toBe(false);
});

test('sem marcar nada, a conta nova é comum, e dados incompletos não são enviados', async () => {
  const createConta = vi.fn<ClienteApi['createConta']>(async () => ({ erro: 'indisponivel' }));
  await abrir({ createConta });
  await clicar('Criar conta');
  expect((await screen.findByRole('alert')).textContent).toBe('Escreva o nome da pessoa.');
  await preencher('Lia', 'lia');
  await clicar('Criar conta');
  expect(screen.getByRole('alert').textContent).toContain('Escreva um e-mail válido');
  expect(createConta).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText('E-mail'), '@fabrica.exemplo');
  await clicar('Criar conta');
  expect(createConta.mock.calls).toEqual([[{ nome: 'Lia', email: 'lia@fabrica.exemplo', papel: 'comum' }]]);
  expect((await screen.findByRole('alert')).textContent).toContain('Não tivemos resposta');
  expect(screen.getByLabelText<HTMLInputElement>('Nome').value).toBe('Lia');
});

test('e-mail repetido mostra o motivo e mantém o que foi escrito', async () => {
  await abrir();
  await preencher('Outra Bia', 'bia@fabrica.exemplo');
  await clicar('Criar conta');
  expect((await screen.findByRole('alert')).textContent).toBe('Este e-mail já tem uma conta. Use outro.');
  expect(screen.getByLabelText<HTMLInputElement>('E-mail').value).toBe('bia@fabrica.exemplo');
});

test('mudar o papel pede confirmação, e voltar não muda nada', async () => {
  const { api, container } = await abrir();
  const changePapel = vi.spyOn(api, 'changePapel');
  await screen.findByRole('article', { name: 'Bia' });
  await userEvent.click(getConta('Bia').getByRole('button', { name: 'Tornar administrador' }));
  const pergunta = screen.getByText('Bia vai poder mudar limites, aprovar compras e cuidar das contas.');
  expect(document.activeElement).toBe(pergunta);
  await expectAcessivel(container);
  await clicar('Voltar');
  expect(changePapel).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(getConta('Bia').getByRole('button', { name: 'Tornar administrador' }));
  await userEvent.click(getConta('Bia').getByRole('button', { name: 'Tornar administrador' }));
  await clicar('Confirmar');
  const aviso = await screen.findByText('Bia agora administra a empresa no Sismo.');
  await waitFor(() => expect(getConta('Bia').getByRole('button', { name: 'Tirar administração' })).toBeTruthy());
  expect(document.activeElement).toBe(aviso);
  expect(changePapel.mock.calls).toEqual([['usu-bia', 'administrador']]);
  await waitFor(() => expect(getConta('Bia').getByRole('button', { name: 'Tirar administração' })).toBeTruthy());
});

test('o único administrador não tem botão para sair', async () => {
  await abrir();
  await screen.findByRole('article', { name: 'Ana' });
  expect(getConta('Ana').queryByRole('button')).toBeNull();
  expect(getConta('Ana').getByText(/A empresa precisa de um administrador/)).toBeTruthy();
});

test('se a api recusar por ser o último, a tela mostra o motivo e busca a lista de novo', async () => {
  const mensagem = 'A empresa precisa de pelo menos um administrador. Escolha outro antes.';
  const listEquipe = vi
    .fn<ClienteApi['listEquipe']>()
    .mockResolvedValueOnce({ dados: { contas: [ANA, { ...BIA, papel: 'administrador' }] } })
    .mockResolvedValue({ dados: { contas: [ANA, BIA] } });
  await abrir({ listEquipe, changePapel: async () => ({ erro: 'recusado', mensagem }) });
  await screen.findByRole('article', { name: 'Ana' });
  await userEvent.click(getConta('Ana').getByRole('button', { name: 'Tirar administração' }));
  await clicar('Confirmar');
  const alerta = await screen.findByRole('alert');
  expect(alerta.textContent).toBe(mensagem);
  await waitFor(() => expect(document.activeElement).toBe(alerta));
  expect(getConta('Bia').getByText('Conta comum')).toBeTruthy();
});

test('quem tira a própria administração volta ao painel sem a Equipe no menu', async () => {
  const { api } = await abrir();
  await api.changePapel('usu-bia', 'administrador');
  await screen.findByRole('article', { name: 'Bia' });
  await userEvent.click(getConta('Bia').getByRole('button', { name: 'Tornar administrador' }));
  await clicar('Confirmar');
  await waitFor(() => expect(getConta('Ana').getByRole('button', { name: 'Tirar administração' })).toBeTruthy());
  await userEvent.click(getConta('Ana').getByRole('button', { name: 'Tirar administração' }));
  expect(screen.getByText(/^Você não vai mais poder/)).toBeTruthy();
  await clicar('Confirmar');
  await waitFor(() => expect(location.pathname).toBe('/'));
  await screen.findByRole('navigation');
  expect(screen.queryByRole('link', { name: 'Equipe' })).toBeNull();
});

test('quem perdeu a administração em outro lugar sai da tela', async () => {
  const listEquipe = vi.fn<ClienteApi['listEquipe']>(async () => ({ erro: 'sem_acesso' }));
  await abrir({ listEquipe });
  await waitFor(() => expect(location.pathname).toBe('/'));
  expect(listEquipe).toHaveBeenCalledTimes(1);
});

const semAcesso = async () => ({ erro: 'sem_acesso' as const });

test('quem perdeu a administração e tenta criar uma conta sai da tela', async () => {
  await abrir({ createConta: semAcesso });
  await preencher('Lia', 'lia@fabrica.exemplo');
  await clicar('Criar conta');
  await waitFor(() => expect(location.pathname).toBe('/'));
});

test('quem perdeu a administração e tenta mudar um papel sai da tela', async () => {
  await abrir({ changePapel: semAcesso });
  await screen.findByRole('article', { name: 'Bia' });
  await userEvent.click(getConta('Bia').getByRole('button', { name: 'Tornar administrador' }));
  await clicar('Confirmar');
  await waitFor(() => expect(location.pathname).toBe('/'));
});

test('enquanto envia, um segundo clique não cria outra conta', async () => {
  const createConta = vi.fn<ClienteApi['createConta']>(() => new Promise(() => undefined));
  await abrir({ createConta });
  await preencher('Lia', 'lia@fabrica.exemplo{Enter}{Enter}');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Criando…' }).disabled).toBe(true);
  expect(createConta).toHaveBeenCalledTimes(1);
});

test('conta que já tinha senha não recebe a promessa de outra, e conta removida é explicada', async () => {
  const conta: ContaDaEquipe = { usuarioId: 'usu-rui', nome: 'Rui', email: 'rui@fabrica.exemplo', papel: 'comum' };
  await abrir({
    createConta: async () => ({ dados: { conta, senhaEnviada: false } }),
    changePapel: async () => ({ erro: 'nao_encontrado' }),
  });
  await preencher('Rui', conta.email);
  await clicar('Criar conta');
  expect(await screen.findByText('Conta de Rui criada. A pessoa entra com a senha que já criou.')).toBeTruthy();
  await userEvent.click(getConta('Bia').getByRole('button', { name: 'Tornar administrador' }));
  await clicar('Confirmar');
  expect((await screen.findByRole('alert')).textContent).toBe('Esta conta não está mais na equipe.');
});

test('sem a lista, a tela avisa e deixa tentar de novo', async () => {
  const listEquipe = vi
    .fn<ClienteApi['listEquipe']>()
    .mockResolvedValueOnce({ erro: 'indisponivel' })
    .mockResolvedValue({ dados: { contas: [ANA] } });
  await abrir({ listEquipe });
  expect((await screen.findByRole('alert')).textContent).toBe('Não conseguimos buscar as contas agora. Nada foi mudado.');
  await clicar('Tentar de novo');
  expect(await screen.findByRole('article', { name: 'Ana' })).toBeTruthy();
});
