import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { toCentavos } from '../../src/formatar.ts';
import { TelaLimites } from '../../src/limites/tela-limites.tsx';
import type { Cenario } from '../../src/simulado/create-cliente-simulado.ts';
import type { ClienteApi, Papel } from '../../src/tipos.ts';
import { createServicos, expectAcessivel } from '../apoio.ts';

function abrir(cenario: Cenario, trocas: Partial<ClienteApi> = {}, papel: Papel = 'administrador') {
  const { api } = createServicos(cenario, trocas);
  const saveLimites = vi.fn(api.saveLimites);
  const onSessaoEncerrada = vi.fn();
  const tela = render(
    <MemoryRouter>
      <TelaLimites api={{ ...api, saveLimites }} papel={papel} menu={null} onSessaoEncerrada={onSessaoEncerrada} />
    </MemoryRouter>,
  );
  return { saveLimites, onSessaoEncerrada, ...tela };
}

const getDado = (nome: string) => screen.getByText(nome).nextElementSibling?.textContent?.replace(/\s/g, ' ');

async function escrever(rotulo: string, texto: string) {
  const campo = await screen.findByLabelText(rotulo);
  await userEvent.clear(campo);
  if (texto) await userEvent.type(campo, texto);
}

const salvar = () => userEvent.click(screen.getByRole('button', { name: 'Salvar limites' }));

test('com uma máquina só, ela já vem selecionada, com gasto e reservado separados', async () => {
  const { container } = abrir('uma-maquina');
  expect(await screen.findByRole('heading', { name: 'Motor M-204' })).toBeTruthy();
  expect(getDado('Limite por compra')).toBe('R$ 5.000,00');
  expect(getDado('Gasto')).toBe('R$ 3.500,00');
  expect(getDado('Reservado para compras em andamento')).toBe('R$ 1.500,00');
  expect(getDado('Ainda disponível')).toBe('R$ 3.000,00');
  await screen.findByRole('group', { name: 'Fornecedores permitidos' });
  await expectAcessivel(container);
});

test('com várias máquinas, a pessoa escolhe qual mudar', async () => {
  abrir('normal');
  expect(await screen.findByRole('heading', { name: 'Escolha uma máquina' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: /Bomba B-110/ }));
  expect(await screen.findByText('Sem limites definidos: o agente não pode comprar para esta máquina.')).toBeTruthy();
  expect(screen.queryByText(/nega as compras/)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /Motor M-204/ }));
  expect(await screen.findByText(/nega as compras dela que esperavam aprovação/)).toBeTruthy();
});

test('salvar limites de uma máquina não muda os de outra', async () => {
  const { saveLimites } = abrir('normal');
  await userEvent.click(await screen.findByRole('button', { name: /Bomba B-110/ }));
  await escrever('Limite por compra (R$)', '1.000');
  await escrever('Orçamento total (R$)', '2.500,50');
  await escrever('Válido até', '2099-01-31');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Manutenção Fictícia' }));
  await salvar();
  expect(document.activeElement).toBe(await screen.findByText(/Limites salvos/));
  expect(saveLimites).toHaveBeenCalledWith({
    maquinaId: 'maq-b110',
    limitePorCompraCentavos: 100_000,
    orcamentoTotalCentavos: 250_050,
    fornecedores: ['forn-manutencao'],
    validaAte: '2099-02-01T02:59:59.000Z',
  });
  expect(getDado('Gasto')).toBe('R$ 0,00');
  await userEvent.click(screen.getByRole('button', { name: /Motor M-204/ }));
  await screen.findByRole('heading', { name: 'Motor M-204' });
  expect(getDado('Gasto')).toBe('R$ 3.500,00');
});

test('valores errados são explicados sem enviar', async () => {
  const { saveLimites } = abrir('uma-maquina');
  await screen.findByRole('checkbox', { name: 'Rolamentos Fictícia' });
  const casos: [string, string, string][] = [
    ['Limite por compra (R$)', '9.000', 'O limite por compra não pode ser maior que o orçamento.'],
    ['Limite por compra (R$)', 'mil', 'Escreva os valores em reais, como 5.000,00.'],
    ['Orçamento total (R$)', '2.000.000', 'O orçamento pode ter no máximo R$ 1.000.000,00.'],
    ['Válido até', '2020-01-01', 'A validade precisa ser uma data futura.'],
    ['Válido até', '', 'Escolha até quando os limites valem.'],
  ];
  for (const [rotulo, texto, mensagem] of casos) {
    await escrever('Limite por compra (R$)', '100');
    await escrever('Orçamento total (R$)', '8.000');
    await escrever('Válido até', '2099-01-31');
    await escrever(rotulo, texto);
    await salvar();
    expect(screen.getByRole('alert').textContent).toBe(mensagem);
  }
  await escrever('Válido até', '2099-01-31');
  for (const opcao of screen.getAllByRole('checkbox')) await userEvent.click(opcao);
  await salvar();
  expect(screen.getByRole('alert').textContent).toBe('Escolha pelo menos um fornecedor.');
  expect(saveLimites).not.toHaveBeenCalled();
});

test('a recusa da api aparece com a explicação dela', async () => {
  abrir('uma-maquina', { saveLimites: async () => ({ erro: 'recusado', mensagem: 'A validade precisa ser uma data futura.' }) });
  await screen.findByRole('checkbox', { name: 'Rolamentos Fictícia' });
  await salvar();
  expect((await screen.findByRole('alert')).textContent).toBe('A validade precisa ser uma data futura.');
});

test('sem resposta ao salvar, a tela não diz que salvou nem que falhou', async () => {
  abrir('uma-maquina', { saveLimites: async () => ({ erro: 'indisponivel' }) });
  await screen.findByRole('checkbox', { name: 'Rolamentos Fictícia' });
  await salvar();
  expect((await screen.findByRole('alert')).textContent).toContain('confira os valores antes de salvar');
  expect(screen.queryByText(/Limites salvos/)).toBeNull();
});

test('conta comum vê os limites, mas não muda', async () => {
  abrir('uma-maquina', {}, 'comum');
  expect(await screen.findByText('Só um administrador da sua empresa muda estes limites.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Salvar limites' })).toBeNull();
});

test('gasto fora do ar não esconde os limites', async () => {
  const { api } = createServicos('uma-maquina');
  const getLimites: ClienteApi['getLimites'] = async (maquinaId) => {
    const resposta = await api.getLimites(maquinaId);
    return 'dados' in resposta ? { dados: { ...resposta.dados, gastos: { estado: 'indisponivel' } } } : resposta;
  };
  abrir('uma-maquina', { getLimites });
  expect(await screen.findByText('Não conseguimos conferir o gasto agora.')).toBeTruthy();
  expect(getDado('Orçamento total')).toBe('R$ 8.000,00');
});

test('api fora do ar deixa tentar de novo', async () => {
  abrir('api-fora');
  expect((await screen.findByRole('alert')).textContent).toContain('Nenhum limite foi mudado');
  expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
});

test('sessão encerrada avisa a aplicação', async () => {
  const { onSessaoEncerrada } = abrir('uma-maquina', { saveLimites: async () => ({ erro: 'sessao_encerrada' }) });
  await screen.findByRole('checkbox', { name: 'Rolamentos Fictícia' });
  await salvar();
  expect(onSessaoEncerrada).toHaveBeenCalledTimes(1);
  expect(within(document.body).queryByText(/Limites salvos/)).toBeNull();
});

test.each([
  ['5.000,00', 500_000],
  ['5000', 500_000],
  ['R$ 1.234,5', 123_450],
  ['0', null],
  ['50.00', null],
  ['-10', null],
  ['10,999', null],
  ['19,99', 1_999],
  ['0.500', null],
])('%s em reais vira %s centavos', (texto, centavos) => {
  expect(toCentavos(texto)).toBe(centavos);
});

test('ao trocar de máquina, o formulário não guarda o que foi escrito para a outra', async () => {
  abrir('normal');
  await userEvent.click(await screen.findByRole('button', { name: /Bomba B-110/ }));
  await escrever('Limite por compra (R$)', '777');
  await userEvent.click(screen.getByRole('button', { name: /Compressor C-305/ }));
  await screen.findByRole('heading', { name: 'Compressor C-305' });
  expect((await screen.findByLabelText<HTMLInputElement>('Limite por compra (R$)')).value).toBe('');
});

test('salvar fica travado até os limites novos chegarem', async () => {
  const { api } = createServicos('uma-maquina');
  let liberar = () => undefined as void;
  let buscas = 0;
  const { saveLimites } = abrir('uma-maquina', {
    getLimites: async (maquinaId) => {
      buscas += 1;
      if (buscas > 1) await new Promise<void>((resolve) => (liberar = resolve));
      return api.getLimites(maquinaId);
    },
  });
  await screen.findByRole('checkbox', { name: 'Rolamentos Fictícia' });
  await salvar();
  expect(await screen.findByText(/Limites salvos/)).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Salvando…' }).disabled).toBe(true);
  liberar();
  expect(await screen.findByRole('button', { name: 'Salvar limites' })).toBeTruthy();
  expect(saveLimites).toHaveBeenCalledTimes(1);
});

test('autorização vencida avisa que o agente não pode comprar', async () => {
  const { api } = createServicos('uma-maquina');
  abrir(
    'uma-maquina',
    {
      getLimites: async (maquinaId) => {
        const resposta = await api.getLimites(maquinaId);
        if (!('dados' in resposta) || !resposta.dados.autorizacao) return resposta;
        return { dados: { ...resposta.dados, autorizacao: { ...resposta.dados.autorizacao, estado: 'expirada' } } };
      },
    },
    'comum',
  );
  expect(await screen.findByText(/A validade acabou/)).toBeTruthy();
  expect(getDado('Fornecedores permitidos')).toBe('Rolamentos Fictícia, Manutenção Fictícia');
  expect(getDado('Válido até')).toBe('30/12/2027');
});
