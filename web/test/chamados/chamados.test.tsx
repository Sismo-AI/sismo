import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, test, vi } from 'vitest';
import { TelaChamado } from '../../src/chamados/tela-chamado.tsx';
import { TelaChamados } from '../../src/chamados/tela-chamados.tsx';
import { formatInstante } from '../../src/formatar.ts';
import type { Chamado, ClienteApi, CompraChamado, SituacaoChamado } from '../../src/tipos.ts';
import { createServicos, expectAcessivel } from '../apoio.ts';

async function createApi(trocas: Partial<ClienteApi> = {}) {
  const { acesso, api } = createServicos('normal', trocas);
  await acesso.startSessao('ana@fabrica.exemplo', 'Senha-123');
  return api;
}

async function readChamado(chamadoId = 'cha-1042'): Promise<Chamado> {
  const resposta = await (await createApi()).getChamado(chamadoId);
  if ('erro' in resposta) throw new Error(resposta.erro);
  return resposta.dados;
}

async function abrir(endereco: string, trocas: Partial<ClienteApi> = {}) {
  const tela = { api: await createApi(trocas), menu: null, onSessaoEncerrada: vi.fn() };
  return render(
    <MemoryRouter initialEntries={[endereco]}>
      <Routes>
        <Route path="/chamados" element={<TelaChamados {...tela} />} />
        <Route path="/chamados/:chamadoId" element={<TelaChamado {...tela} />} />
      </Routes>
    </MemoryRouter>,
  );
}

const abrirCom = async (mudancas: Partial<Chamado>) => {
  const dados = { ...(await readChamado()), ...mudancas };
  return abrir('/chamados/cha-1042', { getChamado: async () => ({ dados }) });
};

const readRegiao = async (nome: string) => within(await screen.findByRole('region', { name: nome }));

test('a lista mostra abertos e resolvidos, e leva ao chamado', async () => {
  const { container } = await abrir('/chamados');
  expect(await screen.findByText('2 chamados abertos.')).toBeTruthy();
  const links = screen.getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/chamados/cha-1042', '/chamados/cha-1038', '/chamados/cha-1029']);
  expect(links[2]?.textContent).toContain('Resolvido');
  await expectAcessivel(container);
});

test('as etapas aparecem em ordem, com o trecho e a página do manual', async () => {
  const { container } = await abrir('/chamados/cha-1029');
  const etapas = await readRegiao('O que aconteceu');
  expect(etapas.getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual([
    'Vibração anormal',
    'Manual consultado',
    'Decisão do agente',
    'Pagamento enviado',
    'Pagamento confirmado',
    'Entrega registrada',
    'Máquina de volta ao normal',
  ]);
  expect(etapas.getByText('manual-m204.pdf, página 12')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('Resolvido');
  await expectAcessivel(container);
});

test('a decisão mostra custo da parada, preço, prazo e diagnóstico', async () => {
  await abrir('/chamados/cha-1042');
  const decisao = await readRegiao('Por que o agente decidiu assim');
  for (const valor of ['R$ 64.000', 'R$ 3.850', '3 dias e 2 horas', 'Desgaste do rolamento', '92%', 'ROL-6205']) {
    expect(decisao.getByText((texto) => texto.replace(/\s/g, ' ').replace(',00', '') === valor)).toBeTruthy();
  }
});

test('compra paga mostra o comprovante e o link da transação na Base Sepolia', async () => {
  await abrir('/chamados/cha-1042');
  const compras = await readRegiao('Compras');
  expect(compras.getByText('comp-0002')).toBeTruthy();
  const link = compras.getByRole('link', { name: /Base Sepolia: Peça/ });
  expect(link.getAttribute('href')).toBe(`https://sepolia.basescan.org/tx/0x${'a1'.repeat(32)}`);
});

test('confirmação perdida diz que está conferindo e que não cobra de novo', async () => {
  await abrir('/chamados/cha-1038');
  const compras = await readRegiao('Compras');
  expect(compras.getByText('Conferindo o pagamento')).toBeTruthy();
  expect(compras.getByText('O pagamento está sendo conferido e não será cobrado de novo.')).toBeTruthy();
  expect(compras.queryByRole('link', { name: /Base Sepolia: Peça/ })).toBeNull();
});

test.each<[string, Partial<CompraChamado>, string]>([
  [
    'espera decisão',
    { estado: 'aguardando_aprovacao', motivo: 'acima_do_limite_por_compra', aprovacao: 'pendente' },
    'Esperando aprovação',
  ],
  [
    'foi recusada por uma pessoa',
    { estado: 'aguardando_aprovacao', motivo: 'acima_do_limite_por_compra', aprovacao: 'recusada' },
    'Recusada',
  ],
  ['venceu', { estado: 'aguardando_aprovacao', motivo: 'acima_do_limite_por_compra', aprovacao: 'expirada' }, 'Aprovação vencida'],
  ['foi reaberta', { estado: 'aguardando_aprovacao', aprovacao: 'reaberta' }, 'Reaberta'],
  [
    'falhou depois de reaberta',
    { estado: 'recusada', motivo: 'vendedor_indisponivel', aprovacao: 'reaberta' },
    'O fornecedor não respondeu.',
  ],
  ['foi aprovada e não terminou', { estado: 'aguardando_aprovacao', aprovacao: 'aprovada' }, 'Aprovada, falta concluir'],
  ['não teve a aprovação conferida', { estado: 'aguardando_aprovacao', aprovacao: 'indisponivel' }, 'Aprovação não conferida'],
  ['não foi aceita', { estado: 'recusada', motivo: 'pagamento_recusado', aprovacao: null }, 'Não concluída'],
])('compra que %s mostra o estado certo', async (_, mudancas, esperado) => {
  const base = {
    tipo: 'peca',
    descricao: 'Rolamento',
    fornecedorNome: 'Loja',
    valorCentavos: 1,
    atualizadoEm: '2026-12-29T12:00:00Z',
  } as const;
  const compra = { ...base, estado: 'pendente', motivo: 'x', aprovacao: null, ...mudancas } as CompraChamado;
  await abrirCom({ compras: { estado: 'disponivel', dados: [compra] } });
  expect((await readRegiao('Compras')).getByText(esperado)).toBeTruthy();
});

test.each<[SituacaoChamado, string, boolean]>([
  ['esperando_aprovacao', 'Esperando aprovação', true],
  ['aprovacao_vencida', 'Aprovação vencida', true],
  ['falta_concluir', 'Aprovada, falta concluir', true],
  ['precisa_de_uma_pessoa', 'Precisa de uma pessoa', false],
  ['em_andamento', 'Em andamento', false],
])('situação %s aparece no topo', async (situacao, nome, hasLink) => {
  await abrirCom({ situacao: { estado: 'disponivel', dados: situacao } });
  expect((await screen.findByRole('status')).textContent).toContain(nome);
  expect(screen.queryByRole('link', { name: 'Ver aprovações' }) !== null).toBe(hasLink);
});

test('sem conferir as compras, não inventa a situação e mantém as etapas', async () => {
  await abrirCom({ situacao: { estado: 'indisponivel' }, compras: { estado: 'indisponivel' } });
  expect((await screen.findByRole('status')).textContent).toContain('Situação indisponível');
  expect((await readRegiao('Compras')).getByRole('alert')).toBeTruthy();
  expect((await readRegiao('O que aconteceu')).getByText('Manual consultado')).toBeTruthy();
});

test('chamado que não existe oferece a lista; api fora do ar oferece tentar de novo', async () => {
  const { unmount } = await abrir('/chamados/cha-nada');
  expect((await screen.findByRole('alert')).textContent).toBe('Este chamado não existe na sua empresa.');
  expect(screen.getByRole('link', { name: 'Ver todos os chamados' })).toBeTruthy();
  unmount();
  await abrir('/chamados/cha-1042', { getChamado: async () => ({ erro: 'indisponivel' }) });
  expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
});

test('recusa em vigor leva às aprovações, para alguém poder reabrir', async () => {
  const { compras } = await readChamado();
  if (compras.estado !== 'disponivel') throw new Error('simulado sem compras');
  const dados = compras.dados.map((compra) => ({ ...compra, estado: 'aguardando_aprovacao', aprovacao: 'recusada' }) as const);
  await abrirCom({ situacao: { estado: 'disponivel', dados: 'precisa_de_uma_pessoa' }, compras: { estado: 'disponivel', dados } });
  expect(await screen.findByRole('link', { name: 'Ver aprovações' })).toBeTruthy();
});

test('a data mostra o ano quando não é o atual', () => {
  const agora = new Date('2027-01-01T15:00:00Z');
  expect(formatInstante('2027-01-01T13:00:00Z', agora)).toBe('às 10:00');
  expect(formatInstante('2026-01-01T13:00:00Z', agora)).toBe('em 01/01/2026 às 10:00');
});

test('o chamado traz a conversa dele com o agente', async () => {
  const listMensagens = vi.fn<ClienteApi['listMensagens']>(async () => ({ dados: { mensagens: [] } }));
  await abrir('/chamados/cha-1042', { listMensagens });
  expect((await readRegiao('Converse com o agente')).getByRole('textbox', { name: 'Mensagem' })).toBeTruthy();
  expect(listMensagens).toHaveBeenCalledWith('cha-1042');
});
