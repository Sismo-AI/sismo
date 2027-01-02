import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { Conversa } from '../../src/chat/conversa.tsx';
import type { ClienteApi, MensagemChat } from '../../src/tipos.ts';
import { createServicos, expectAcessivel } from '../apoio.ts';

const mensagem: MensagemChat = {
  mensagemId: 'msg-0001',
  autorNome: 'Ana',
  texto: 'Por que o frete comum?',
  criadaEm: '2026-12-29T12:10:00.000Z',
  estado: 'respondida',
  resposta: 'Porque a peça chega a tempo.',
};
const comFalha: MensagemChat = {
  mensagemId: 'msg-0001',
  autorNome: 'Ana',
  texto: mensagem.texto,
  criadaEm: mensagem.criadaEm,
  estado: 'falhou',
};
const listCom =
  (...mensagens: MensagemChat[]): ClienteApi['listMensagens'] =>
  async () => ({ dados: { mensagens } });

async function abrir(trocas: Partial<ClienteApi> = {}) {
  const { acesso, api } = createServicos('normal', trocas);
  await acesso.startSessao('ana@fabrica.exemplo', 'Senha-123');
  const onSessaoEncerrada = vi.fn();
  const tela = render(<Conversa api={api} chamadoId="cha-1042" onSessaoEncerrada={onSessaoEncerrada} />);
  await act(async () => undefined);
  return { ...tela, onSessaoEncerrada };
}
const getCampo = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Mensagem' });

test('a conversa mostra quem perguntou e a resposta do agente', async () => {
  const { container } = await abrir({ listMensagens: listCom(mensagem) });
  expect(await screen.findByText('Porque a peça chega a tempo.')).toBeTruthy();
  expect(screen.getByText('Ana')).toBeTruthy();
  await expectAcessivel(container);
});

test('a mensagem é enviada, e o campo só é limpo depois da confirmação', async () => {
  await abrir();
  await userEvent.type(getCampo(), 'Quando chega a peça?');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('Quando chega a peça?', { selector: '.mensagem-texto' })).toBeTruthy();
  expect(screen.getByText('Respondendo…')).toBeTruthy();
  await waitFor(() => expect(getCampo().value).toBe(''));
});

test('sem resposta, o texto fica no campo, e enviar de novo usa o mesmo identificador', async () => {
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>(async () => ({ erro: 'indisponivel' }));
  await abrir({ sendMensagem });
  const botao = screen.getByRole('button', { name: 'Enviar' });
  await userEvent.type(getCampo(), 'Compre a peça');
  await userEvent.click(botao);
  expect(await screen.findByText(/Não sabemos se a mensagem chegou/)).toBeTruthy();
  expect(getCampo().value).toBe('Compre a peça');
  await userEvent.click(botao);
  await userEvent.type(getCampo(), ' hoje');
  await userEvent.click(botao);
  const ids = sendMensagem.mock.calls.map(([, { mensagemId }]) => mensagemId);
  expect(ids).toHaveLength(3);
  expect(ids[1]).toBe(ids[0]);
  expect(ids[2]).not.toBe(ids[0]);
  expect(ids[0]).toMatch(/^msg-[a-z0-9-]{1,60}$/);
});

test('se o agente falhar, aparece "Não consegui responder", e reenviar repete a mesma mensagem', async () => {
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>(async () => ({ dados: { mensagem } }));
  await abrir({ sendMensagem, listMensagens: listCom(comFalha) });
  expect(await screen.findByText('Não consegui responder.')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: /^Reenviar/ }));
  expect(sendMensagem).toHaveBeenCalledWith('cha-1042', { mensagemId: 'msg-0001', texto: mensagem.texto });
});

test('mensagem e resposta aparecem como texto puro', async () => {
  const texto = '<img src=x onerror=alert(1)> **Compre**';
  const { container } = await abrir({ listMensagens: listCom({ ...mensagem, texto, resposta: '<b>ok</b>' }) });
  expect(await screen.findByText(texto)).toBeTruthy();
  expect(screen.getByText('<b>ok</b>')).toBeTruthy();
  expect(container.querySelector('img, b')).toBeNull();
});

test('o campo aceita até 500 caracteres e não envia vazio', async () => {
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>();
  await abrir({ sendMensagem });
  expect(getCampo().maxLength).toBe(500);
  await userEvent.type(getCampo(), '   ');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect(await screen.findByText('Escreva uma mensagem.')).toBeTruthy();
  expect(sendMensagem).not.toHaveBeenCalled();
});

test('cliques repetidos enviam uma vez só', async () => {
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>(() => new Promise(() => undefined));
  await abrir({ sendMensagem });
  await userEvent.type(getCampo(), 'Oi');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await userEvent.click(screen.getByRole('button', { name: 'Enviando…' }));
  expect(sendMensagem).toHaveBeenCalledTimes(1);
});

test('conversa fora do ar avisa, e sessão encerrada volta para o login', async () => {
  const { onSessaoEncerrada } = await abrir({
    listMensagens: async () => ({ erro: 'indisponivel' }),
    sendMensagem: async () => ({ erro: 'sessao_encerrada' }),
  });
  expect(await screen.findByText('Não conseguimos buscar a conversa agora.')).toBeTruthy();
  await userEvent.type(getCampo(), 'Oi');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(onSessaoEncerrada).toHaveBeenCalled());
});

test('reenviar outra mensagem não troca o identificador do envio sem resposta', async () => {
  const respostas: Awaited<ReturnType<ClienteApi['sendMensagem']>>[] = [
    { erro: 'indisponivel' },
    { dados: { mensagem } },
    { erro: 'indisponivel' },
  ];
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>(async () => respostas.shift() ?? { dados: { mensagem } });
  await abrir({ sendMensagem, listMensagens: listCom(comFalha) });
  await userEvent.type(getCampo(), 'Compre a peça');
  const nomes = ['Enviar', /^Reenviar/, /^Reenviar/, 'Enviar'];
  for (const name of nomes) await userEvent.click(screen.getByRole('button', { name }));
  const ids = sendMensagem.mock.calls.map(([, { mensagemId }]) => mensagemId);
  expect(ids).toHaveLength(4);
  expect(ids[3]).toBe(ids[0]);
  expect(ids.slice(1, 3)).toEqual(['msg-0001', 'msg-0001']);
  await waitFor(() => expect(getCampo().value).toBe(''));
});

test('reenviar pela lista a mensagem sem resposta também limpa o campo', async () => {
  const enviadas: MensagemChat[] = [];
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>(async (_, envio) => {
    if (enviadas.length > 0) return { dados: { mensagem } };
    enviadas.push({ ...comFalha, ...envio });
    return { erro: 'indisponivel' };
  });
  await abrir({ sendMensagem, listMensagens: async () => ({ dados: { mensagens: [comFalha, ...enviadas] } }) });
  await userEvent.type(getCampo(), 'Compre a peça');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await userEvent.click(screen.getByRole('button', { name: /^Reenviar: Por que/ }));
  expect(getCampo().value).toBe('Compre a peça');
  await userEvent.click(await screen.findByRole('button', { name: 'Reenviar: Compre a peça' }));
  await waitFor(() => expect(getCampo().value).toBe(''));
});

test('o que a pessoa digita durante o envio não é apagado', async () => {
  let responder: (resposta: Awaited<ReturnType<ClienteApi['sendMensagem']>>) => void = () => undefined;
  await abrir({ sendMensagem: () => new Promise((resolve) => (responder = resolve)) });
  await userEvent.type(getCampo(), 'Oi');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  await userEvent.type(getCampo(), ', quando chega?');
  await act(async () => responder({ dados: { mensagem } }));
  expect(await screen.findByRole('button', { name: 'Enviar' })).toBeTruthy();
  expect(getCampo().value).toBe('Oi, quando chega?');
});

test('reenviar mantém o foco na mensagem e não aceita clique repetido', async () => {
  const sendMensagem = vi.fn<ClienteApi['sendMensagem']>(() => new Promise(() => undefined));
  await abrir({ sendMensagem, listMensagens: listCom(comFalha) });
  const botao = screen.getByRole('button', { name: /^Reenviar/ });
  await userEvent.click(botao);
  expect(document.activeElement?.tagName).toBe('LI');
  await userEvent.click(botao);
  expect(sendMensagem).toHaveBeenCalledTimes(1);
});

test('envio recusado mostra o motivo que veio da api', async () => {
  await abrir({ sendMensagem: async () => ({ erro: 'recusado', mensagem: 'Escreva de novo.' }) });
  expect(screen.getByText('Nenhuma mensagem ainda.')).toBeTruthy();
  await userEvent.type(getCampo(), 'Oi');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Escreva de novo.');
});

test.each<[string, MensagemChat, number]>([
  ['3 segundos enquanto o agente responde', { ...comFalha, estado: 'processando' }, 2],
  ['10 segundos no resto do tempo', mensagem, 1],
])('a conversa é atualizada a cada %s', async (_, atual, buscas) => {
  vi.useFakeTimers();
  try {
    const listMensagens = vi.fn(listCom(atual));
    await abrir({ listMensagens });
    await act(() => vi.advanceTimersByTimeAsync(3_500));
    expect(listMensagens).toHaveBeenCalledTimes(buscas);
  } finally {
    vi.useRealTimers();
  }
});
