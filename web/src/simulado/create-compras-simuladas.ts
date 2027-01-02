import type { Aprovacao, Autorizacao, ClienteApi, Fornecedor, Gastos, Resposta } from '../tipos.ts';

type Compras = Omit<
  ClienteApi,
  | 'listMensagens'
  | 'sendMensagem'
  | 'getConta'
  | 'listEquipe'
  | 'createConta'
  | 'changePapel'
  | 'getPainel'
  | 'listChamados'
  | 'getChamado'
  | 'getDemonstracao'
  | 'changeCenario'
  | 'runComando'
>;
type Situacao = 'normal' | 'vazio' | 'fora';

const MINUTO_MS = 60_000;
const FORNECEDORES: Fornecedor[] = [
  { fornecedorId: 'forn-rolamentos', nome: 'Rolamentos Fictícia' },
  { fornecedorId: 'forn-manutencao', nome: 'Manutenção Fictícia' },
];

const AUTORIZACAO: Autorizacao = {
  autorizacaoId: 'aut-0001',
  maquinaId: 'maq-m204',
  limitePorCompraCentavos: 500_000,
  orcamentoTotalCentavos: 800_000,
  fornecedores: FORNECEDORES,
  validaAte: '2027-12-31T02:59:59.000Z',
  estado: 'ativa',
};

function createAprovacoes(agora: number): Aprovacao[] {
  const criar = (numero: number, criadaHaMinutos: number, mudancas: Partial<Aprovacao>): Aprovacao => ({
    aprovacaoId: `apr-000${numero}`,
    chamadoId: `cha-000${numero}`,
    maquinaNome: 'Motor M-204',
    fornecedorNome: 'Rolamentos Fictícia',
    descricao: 'Rolamento do motor M-204, com entrega no mesmo dia',
    valorCentavos: 900_000,
    motivo: 'acima_do_limite_por_compra',
    criadaEm: new Date(agora - criadaHaMinutos * MINUTO_MS).toISOString(),
    expiraEm: new Date(agora + (30 - criadaHaMinutos) * MINUTO_MS).toISOString(),
    estado: 'pendente',
    compra: null,
    acao: 'decidir',
    decisaoRepetivel: null,
    ...mudancas,
  });
  const visita = { descricao: 'Visita de um técnico para trocar o rolamento', fornecedorNome: 'Manutenção Fictícia' };
  return [
    criar(1, 12, {}),
    criar(2, 20, { ...visita, valorCentavos: 620_000, estado: 'usada', compra: 'nao_concluida', acao: 'concluir' }),
    criar(3, 90, { ...visita, valorCentavos: 300_000, motivo: 'orcamento_excedido', estado: 'expirada', acao: 'pedir_de_novo' }),
    criar(4, 200, {
      valorCentavos: 1_250_000,
      estado: 'recusada',
      motivoRecusa: 'Temos essa peça no estoque.',
      acao: 'reabrir',
      decisaoRepetivel: 'recusar',
    }),
  ];
}

export function createComprasSimuladas(getSituacao: () => Situacao): Compras {
  const autorizacoes = new Map([[AUTORIZACAO.maquinaId, AUTORIZACAO]]);
  const gastos = new Map<string, Gastos>([[AUTORIZACAO.autorizacaoId, { gastoCentavos: 350_000, reservadoCentavos: 150_000 }]]);
  let aprovacoes: Aprovacao[] | undefined;

  const respond = <T>(getDados: () => T): Promise<Resposta<T>> =>
    Promise.resolve(getSituacao() === 'fora' ? { erro: 'indisponivel' } : { dados: getDados() });
  const listar = () => (aprovacoes ??= createAprovacoes(Date.now()));
  const mudar = (aprovacaoId: string, mudancas: Partial<Aprovacao>) => {
    aprovacoes = listar().map((aprovacao) => (aprovacao.aprovacaoId === aprovacaoId ? { ...aprovacao, ...mudancas } : aprovacao));
  };

  return {
    getLimites: (maquinaId) =>
      respond(() => {
        const autorizacao = getSituacao() === 'vazio' ? undefined : autorizacoes.get(maquinaId);
        if (!autorizacao) return { autorizacao: null, gastos: null };
        const dados = gastos.get(autorizacao.autorizacaoId) ?? { gastoCentavos: 0, reservadoCentavos: 0 };
        return { autorizacao, gastos: { estado: 'disponivel', dados } };
      }),
    listFornecedores: () => respond(() => ({ fornecedores: FORNECEDORES })),
    saveLimites: (pedido) =>
      respond(() => {
        const fornecedores = FORNECEDORES.filter(({ fornecedorId }) => pedido.fornecedores.includes(fornecedorId));
        const autorizacao: Autorizacao = { ...pedido, fornecedores, autorizacaoId: `aut-${Date.now()}`, estado: 'ativa' };
        autorizacoes.set(pedido.maquinaId, autorizacao);
        return { autorizacao };
      }),
    listAprovacoes: () =>
      respond(() => {
        const lista = getSituacao() === 'vazio' ? [] : listar();
        return { agora: new Date().toISOString(), aprovacoes: lista };
      }),
    decideAprovacao: (aprovacaoId, decisao) =>
      respond(() => {
        if (decisao.decisao === 'recusar') {
          const { motivoRecusa } = decisao;
          mudar(aprovacaoId, {
            estado: 'recusada',
            acao: 'reabrir',
            decisaoRepetivel: 'recusar',
            ...(motivoRecusa ? { motivoRecusa } : {}),
          });
          return { estado: 'recusada', compra: null, agenteAvisado: true };
        }
        mudar(aprovacaoId, { estado: 'usada', compra: 'concluida', acao: 'nenhuma', decisaoRepetivel: 'aprovar' });
        return { estado: 'usada', compra: 'concluida', agenteAvisado: true };
      }),
    requestAgain: (aprovacaoId) =>
      respond(() => {
        const agora = Date.now();
        mudar(aprovacaoId, {
          estado: 'pendente',
          acao: 'decidir',
          criadaEm: new Date(agora).toISOString(),
          expiraEm: new Date(agora + 30 * MINUTO_MS).toISOString(),
        });
        return { agenteAvisado: true };
      }),
    reopenAprovacao: (aprovacaoId) =>
      respond(() => {
        mudar(aprovacaoId, { reabertaEm: new Date().toISOString(), decisaoRepetivel: null });
        return { agenteAvisado: true };
      }),
  };
}
