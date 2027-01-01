import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { formatTempoRestante } from '../../src/aprovacoes/get-situacao-aprovacao.ts';
import { TelaAprovacoes } from '../../src/aprovacoes/tela-aprovacoes.tsx';
import type { Cenario } from '../../src/simulado/create-cliente-simulado.ts';
import type { Aprovacao, ClienteApi, Papel } from '../../src/tipos.ts';
import { createServicos, expectAcessivel } from '../apoio.ts';

afterEach(() => void vi.useRealTimers());

function abrir(trocas: Partial<ClienteApi> = {}, papel: Papel = 'administrador', cenario: Cenario = 'normal') {
  const { api } = createServicos(cenario, trocas);
  const decideAprovacao = vi.fn(api.decideAprovacao);
  const listAprovacoes = vi.fn(api.listAprovacoes);
  const tela = render(
    <MemoryRouter>
      <TelaAprovacoes api={{ ...api, decideAprovacao, listAprovacoes }} papel={papel} menu={null} onSessaoEncerrada={() => undefined} />
    </MemoryRouter>,
  );
  return { decideAprovacao, listAprovacoes, ...tela };
}

const findCompra = async (situacao: string) => {
  const compra = (await screen.findByText(situacao)).closest('article');
  if (!compra) throw new Error('A situação deveria estar dentro de uma compra.');
  return within(compra);
};

const listarCom = async (mudancas: Partial<Aprovacao>): Promise<Partial<ClienteApi>> => {
  const resposta = await createServicos().api.listAprovacoes();
  if (!('dados' in resposta)) throw new Error('O cenário deveria ter dados.');
  const aprovacoes = resposta.dados.aprovacoes.slice(0, 1).map((aprovacao) => ({ ...aprovacao, ...mudancas }));
  return { listAprovacoes: async () => ({ dados: { ...resposta.dados, aprovacoes } }) };
};

test('mostra item, fornecedor, valor, motivo e tempo restante', async () => {
  const { container } = abrir();
  const compra = await findCompra('Esperando decisão');
  expect(compra.getByRole('heading').textContent).toBe('Rolamento do motor M-204, com entrega no mesmo dia');
  expect(compra.getByText('Rolamentos Fictícia')).toBeTruthy();
  expect(compra.getByText('O valor passa do limite por compra.')).toBeTruthy();
  expect(compra.getByText('Faltam 18 minutos para decidir.')).toBeTruthy();
  expect(screen.getByText('1 compra esperando decisão.')).toBeTruthy();
  await expectAcessivel(container);
});

test('aprovar paga a compra e tira os botões, mesmo com dois cliques', async () => {
  const { decideAprovacao } = abrir();
  await userEvent.dblClick(await screen.findByRole('button', { name: /^Aprovar R\$\s9\.000,00$/ }));
  const compra = await findCompra('Aprovada e paga');
  expect(compra.queryByRole('button', { name: /^Aprovar/ })).toBeNull();
  expect(decideAprovacao).toHaveBeenCalledTimes(1);
  expect(decideAprovacao).toHaveBeenCalledWith('apr-0001', { decisao: 'aprovar' });
});

test('recusar pede confirmação e leva o motivo', async () => {
  const { decideAprovacao } = abrir();
  await userEvent.click(await screen.findByRole('button', { name: 'Recusar' }));
  expect(decideAprovacao).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText('Motivo da recusa (opcional)'), 'Usar o estoque');
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar recusa' }));
  expect(await screen.findByText('Compra recusada. O agente foi avisado.')).toBeTruthy();
  expect(decideAprovacao).toHaveBeenCalledWith('apr-0001', { decisao: 'recusar', motivoRecusa: 'Usar o estoque' });
  expect(screen.getByText('Usar o estoque')).toBeTruthy();
});

test('decisão oposta mostra o que outra pessoa decidiu e busca de novo', async () => {
  const mensagem = 'Outra pessoa já recusou esta compra.';
  const { listAprovacoes } = abrir({ decideAprovacao: async () => ({ erro: 'recusado', mensagem }) });
  await userEvent.click(await screen.findByRole('button', { name: /^Aprovar/ }));
  expect(await screen.findByText(mensagem)).toBeTruthy();
  expect(listAprovacoes).toHaveBeenCalledTimes(2);
});

test('aprovada sem compra concluída deixa concluir, sem nova decisão', async () => {
  const { decideAprovacao } = abrir();
  const compra = await findCompra('Aprovada, compra não concluída');
  await userEvent.click(compra.getByRole('button', { name: 'Concluir a compra' }));
  expect(decideAprovacao).toHaveBeenCalledWith('apr-0002', { decisao: 'aprovar' });
  expect(await compra.findByText('Aprovada e paga. O agente foi avisado.')).toBeTruthy();
});

test('pagamento em conferência diz que não cobra de novo e não oferece ação', async () => {
  abrir(await listarCom({ estado: 'usada', compra: 'conferindo', acao: 'nenhuma' }));
  const compra = await findCompra('Aprovada, conferindo o pagamento');
  expect(compra.getByText(/não será cobrado de novo/)).toBeTruthy();
  expect(compra.queryByRole('button')).toBeNull();
});

test('sem resposta ao aprovar, a tela pede para conferir antes de repetir', async () => {
  abrir({ decideAprovacao: async () => ({ erro: 'indisponivel' }) });
  await userEvent.click(await screen.findByRole('button', { name: /^Aprovar/ }));
  expect(await screen.findByText(/Confira como a compra está/)).toBeTruthy();
});

test('agente sem aviso aparece no resultado', async () => {
  abrir({ decideAprovacao: async () => ({ dados: { estado: 'usada', compra: 'concluida', agenteAvisado: false } }) });
  await userEvent.click(await screen.findByRole('button', { name: /^Aprovar/ }));
  expect(await screen.findByText('Aprovada e paga. O agente ainda não recebeu o aviso.')).toBeTruthy();
});

test('conta comum não decide nem reabre, mas pede de novo a vencida', async () => {
  abrir({}, 'comum');
  const vencida = await findCompra('Vencida');
  expect(screen.getAllByRole('button')).toHaveLength(1);
  await userEvent.click(vencida.getByRole('button', { name: 'Pedir de novo' }));
  expect(await screen.findByText('Pedido enviado. O agente vai conferir o preço de novo.')).toBeTruthy();
});

test('administrador reabre a recusada', async () => {
  abrir();
  const recusada = await findCompra('Recusada');
  expect(recusada.getByText('Temos essa peça no estoque.')).toBeTruthy();
  await userEvent.click(recusada.getByRole('button', { name: 'Reabrir compra' }));
  expect(await recusada.findByText('Compra reaberta. O agente já foi avisado.')).toBeTruthy();
  expect(await recusada.findByRole('button', { name: 'Avisar o agente de novo' })).toBeTruthy();
});

test('sem compras, a tela explica quando elas aparecem', async () => {
  abrir({}, 'administrador', 'vazio');
  expect(await screen.findByText('Nenhuma compra esperando decisão.')).toBeTruthy();
  expect(screen.getByText('Nada por aqui')).toBeTruthy();
});

test('api fora do ar avisa que nada foi comprado', async () => {
  abrir({}, 'administrador', 'api-fora');
  expect((await screen.findByRole('alert')).textContent).toContain('Nenhuma compra foi feita por causa deste erro.');
});

test('o tempo restante usa o relógio do servidor', () => {
  expect(formatTempoRestante('2027-01-01T12:30:00Z', '2027-01-01T12:10:30Z')).toBe('Faltam 20 minutos para decidir.');
  expect(formatTempoRestante('2027-01-01T12:30:00Z', '2027-01-01T12:29:30Z')).toBe('Falta menos de 1 minuto para decidir.');
});

test('a lista que se atualiza no meio da ação não destrava os botões', async () => {
  vi.useFakeTimers();
  const avancar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const { api } = createServicos();
  let buscas = 0;
  const { decideAprovacao, listAprovacoes } = abrir({
    decideAprovacao: () =>
      new Promise((resolve) => setTimeout(() => resolve({ dados: { estado: 'usada', compra: 'concluida', agenteAvisado: true } }), 15_000)),
    listAprovacoes: async () => {
      buscas += 1;
      if (buscas > 2) await new Promise((resolve) => setTimeout(resolve, 2_000));
      return api.listAprovacoes();
    },
  });
  await avancar(0);
  const compra = within(screen.getByText('Esperando decisão').closest('article') as HTMLElement);
  const isTravada = () => compra.getAllByRole<HTMLButtonElement>('button').every(({ disabled }) => disabled);
  fireEvent.click(compra.getByRole('button', { name: /^Aprovar/ }));
  await avancar(10_000);
  expect(listAprovacoes).toHaveBeenCalledTimes(2);
  expect(isTravada()).toBe(true);
  await avancar(6_000);
  expect(compra.getByText('Aprovada e paga. O agente foi avisado.')).toBeTruthy();
  expect(isTravada()).toBe(true);
  await avancar(2_000);
  expect(isTravada()).toBe(false);
  expect(decideAprovacao).toHaveBeenCalledTimes(1);
});

test('compra paga ou recusada deixa o administrador avisar o agente de novo', async () => {
  const { decideAprovacao } = abrir();
  const recusada = await findCompra('Recusada');
  await userEvent.click(recusada.getByRole('button', { name: 'Avisar o agente de novo' }));
  expect(decideAprovacao).toHaveBeenLastCalledWith('apr-0004', { decisao: 'recusar' });
  await userEvent.click(screen.getByRole('button', { name: /^Aprovar/ }));
  const paga = await findCompra('Aprovada e paga');
  await userEvent.click(await paga.findByRole('button', { name: 'Avisar o agente de novo' }));
  expect(decideAprovacao).toHaveBeenLastCalledWith('apr-0001', { decisao: 'aprovar' });
});

test('a compra que espera decisão aparece primeiro, e a lista se atualiza sozinha', async () => {
  vi.useFakeTimers();
  const { api } = createServicos();
  const { listAprovacoes } = abrir({
    listAprovacoes: async () => {
      const resposta = await api.listAprovacoes();
      if (!('dados' in resposta)) return resposta;
      const aprovacoes = resposta.dados.aprovacoes.map((item) =>
        item.acao === 'decidir' ? { ...item, criadaEm: '2026-01-01T00:00:00Z' } : item,
      );
      return { dados: { ...resposta.dados, aprovacoes: aprovacoes.toReversed() } };
    },
  });
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(screen.getAllByRole('article')[0]?.textContent).toContain('Esperando decisão');
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(listAprovacoes).toHaveBeenCalledTimes(2);
});

test('a resposta de uma compra não tira o foco de quem escreve em outra', async () => {
  let responder = () => undefined as void;
  const { api } = createServicos();
  const resposta = await api.listAprovacoes();
  if (!('dados' in resposta)) throw new Error('O cenário deveria ter dados.');
  const [primeira] = resposta.dados.aprovacoes;
  if (!primeira) throw new Error('O cenário deveria ter uma compra.');
  const aprovacoes = [primeira, { ...primeira, aprovacaoId: 'apr-0009', descricao: 'Outra compra' }];
  abrir({
    listAprovacoes: async () => ({ dados: { ...resposta.dados, aprovacoes } }),
    decideAprovacao: () =>
      new Promise((resolve) => {
        responder = () => resolve({ dados: { estado: 'usada', compra: 'concluida', agenteAvisado: true } });
      }),
  });
  const [compraA, compraB] = await screen.findAllByRole('article');
  if (!compraA || !compraB) throw new Error('As duas compras deveriam aparecer.');
  await userEvent.click(within(compraA).getByRole('button', { name: /^Aprovar/ }));
  await userEvent.click(within(compraB).getByRole('button', { name: 'Recusar' }));
  const motivo = within(compraB).getByLabelText('Motivo da recusa (opcional)');
  await userEvent.type(motivo, 'Usar');
  responder();
  const aviso = await within(compraA).findByText('Aprovada e paga. O agente foi avisado.');
  expect(document.activeElement).toBe(motivo);
  await userEvent.type(motivo, ' o estoque');
  expect((motivo as HTMLTextAreaElement).value).toBe('Usar o estoque');
  expect(aviso).toBeTruthy();
});

test('sem outro campo em uso, o foco vai para o resultado', async () => {
  abrir();
  await userEvent.click(await screen.findByRole('button', { name: /^Aprovar/ }));
  expect(document.activeElement).toBe(await screen.findByText('Aprovada e paga. O agente foi avisado.'));
});
