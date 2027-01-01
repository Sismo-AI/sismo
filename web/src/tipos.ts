export type Papel = 'administrador' | 'comum' | 'desenvolvedor';

export type Conta = { nome: string; email: string; papel: Papel };

export type Leitura = {
  empresaId: string;
  maquinaId: string;
  medidoEm: string;
  medida: { grandeza: 'vibracao_rms_mm_s'; valor: number; limiteNormal: number };
  normal: boolean;
};

export type ChamadoAberto = { chamadoId: string; abertoEm: string };

export type Parte<T> = { estado: 'disponivel'; dados: T } | { estado: 'indisponivel' };

export type MaquinaPainel = {
  maquinaId: string;
  nome: string;
  leitura: Parte<Leitura>;
  ultimaHora?: Parte<Leitura[]>;
  chamado?: Parte<ChamadoAberto | null>;
};

export type Painel = { maquinas: MaquinaPainel[] };

export type Fornecedor = { fornecedorId: string; nome: string };

export type Autorizacao = {
  autorizacaoId: string;
  maquinaId: string;
  limitePorCompraCentavos: number;
  orcamentoTotalCentavos: number;
  fornecedores: Fornecedor[];
  validaAte: string;
  estado: 'ativa' | 'expirada';
};

export type Gastos = { gastoCentavos: number; reservadoCentavos: number };

export type Limites = { autorizacao: Autorizacao | null; gastos: Parte<Gastos> | null };

export type PedidoLimites = {
  maquinaId: string;
  limitePorCompraCentavos: number;
  orcamentoTotalCentavos: number;
  fornecedores: string[];
  validaAte: string;
};

export type SituacaoCompra = 'concluida' | 'conferindo' | 'nao_concluida' | 'indisponivel';

export type EstadoAprovacao = 'pendente' | 'aprovada' | 'recusada' | 'expirada' | 'usada';

export type AcaoAprovacao = 'decidir' | 'concluir' | 'pedir_de_novo' | 'reabrir' | 'nenhuma';

export type Aprovacao = {
  aprovacaoId: string;
  chamadoId: string;
  maquinaNome: string;
  fornecedorNome: string;
  descricao: string;
  valorCentavos: number;
  motivo: 'acima_do_limite_por_compra' | 'orcamento_excedido';
  criadaEm: string;
  expiraEm: string;
  estado: EstadoAprovacao;
  motivoRecusa?: string;
  reabertaEm?: string;
  compra: SituacaoCompra | null;
  acao: AcaoAprovacao;
  decisaoRepetivel: 'aprovar' | 'recusar' | null;
};

export type ListaAprovacoes = { agora: string; aprovacoes: Aprovacao[] };

export type Decisao = { decisao: 'aprovar' } | { decisao: 'recusar'; motivoRecusa?: string };

export type ResultadoDecisao = { estado: EstadoAprovacao; compra: SituacaoCompra | null; agenteAvisado: boolean };

export type AvisoAgente = { agenteAvisado: true };

export type ErroApi = 'sessao_encerrada' | 'sem_acesso' | 'nao_encontrado' | 'recusado' | 'indisponivel';

export type Resposta<T> = { dados: T } | { erro: ErroApi; mensagem?: string };

export type ClienteApi = {
  getConta: () => Promise<Resposta<Conta>>;
  getPainel: () => Promise<Resposta<Painel>>;
  getLimites: (maquinaId: string) => Promise<Resposta<Limites>>;
  listFornecedores: () => Promise<Resposta<{ fornecedores: Fornecedor[] }>>;
  saveLimites: (pedido: PedidoLimites) => Promise<Resposta<{ autorizacao: Autorizacao }>>;
  listAprovacoes: () => Promise<Resposta<ListaAprovacoes>>;
  decideAprovacao: (aprovacaoId: string, decisao: Decisao) => Promise<Resposta<ResultadoDecisao>>;
  requestAgain: (aprovacaoId: string) => Promise<Resposta<AvisoAgente>>;
  reopenAprovacao: (aprovacaoId: string) => Promise<Resposta<AvisoAgente>>;
};

export type ResultadoEntrada = 'dentro' | 'nova_senha' | 'recusada' | 'bloqueada' | 'indisponivel';

export type ResultadoSenha = 'dentro' | 'senha_fraca' | 'prazo_vencido' | 'indisponivel';

export type Acesso = {
  hasSessao: () => Promise<boolean>;
  startSessao: (email: string, senha: string) => Promise<ResultadoEntrada>;
  defineSenha: (senha: string) => Promise<ResultadoSenha>;
  getToken: () => Promise<string | null>;
  endSessao: () => Promise<void>;
};
