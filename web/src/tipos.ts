export type Papel = 'administrador' | 'comum' | 'desenvolvedor';

export type Conta = { nome: string; email: string; papel: Papel };

export type PapelDaEquipe = Exclude<Papel, 'desenvolvedor'>;

export type PedidoConta = { nome: string; email: string; papel: PapelDaEquipe };

export type ContaDaEquipe = PedidoConta & { usuarioId: string };

export type ContaCriada = { conta: ContaDaEquipe; senhaEnviada: boolean };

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

export type ChamadoDaLista = { chamadoId: string; maquinaNome: string; abertoEm: string; resolvidoEm: string | null };

export type SituacaoChamado =
  | 'resolvido'
  | 'esperando_aprovacao'
  | 'falta_concluir'
  | 'precisa_de_uma_pessoa'
  | 'aprovacao_vencida'
  | 'conferindo_pagamento'
  | 'reparo_agendado'
  | 'em_andamento';

export type EtapaChamado = {
  eventoId: string;
  instante: string;
  etapa:
    | 'alerta'
    | 'manual'
    | 'decisao'
    | 'verificacao'
    | 'aprovacao'
    | 'reserva'
    | 'pagamento'
    | 'confirmacao'
    | 'entrega'
    | 'normalizacao'
    | 'precisa_de_uma_pessoa';
  descricao: string;
  estado?: string;
  fornecedorNome?: string;
  valorCentavos?: number;
  trechoManual?: { documento: string; pagina: number; texto: string };
  contaDecisao?: { custoParadaCentavos: number; custoReparoCentavos: number; prazoHoras: number };
};

export type Diagnostico = { causaProvavel: string; confianca: number; diasAteFalha: number; precisaPeca: boolean; codigoPeca?: string };

export type CompraChamado = {
  tipo: 'diagnostico' | 'peca' | 'tecnico';
  descricao: string;
  fornecedorNome: string;
  valorCentavos: number;
  estado: 'confirmada' | 'pendente' | 'recusada' | 'aguardando_aprovacao';
  motivo: string;
  atualizadoEm: string;
  aprovacao: EstadoAprovacao | 'reaberta' | 'indisponivel' | null;
  txHash?: string;
  entrega?: {
    comprovanteId: string;
    entregueEm: string;
    previsaoEntregaEm?: string;
    agendadoPara?: string;
    diagnostico?: Diagnostico;
  };
};

export type Chamado = ChamadoDaLista & {
  situacao: Parte<SituacaoChamado>;
  etapas: EtapaChamado[];
  compras: Parte<CompraChamado[]>;
};

export type CenarioDemonstracao = 'reparo_concluido' | 'compra_bloqueada' | 'confirmacao_perdida';
export type AcaoSensor = 'simular_falha' | 'normalizar';
export type Demonstracao = { maquinaNome: string };
export type ResultadoComando = {
  resultado: 'alerta_enviado' | 'alerta_ja_enviado' | 'normalizada' | 'ja_normal';
  agenteAvisado?: boolean | null;
};

export type MensagemChat = {
  mensagemId: string;
  autorNome: string;
  texto: string;
  criadaEm: string;
  estado: 'processando' | 'respondida' | 'falhou';
  resposta?: string;
};

export type ErroApi = 'sessao_encerrada' | 'sem_acesso' | 'nao_encontrado' | 'recusado' | 'indisponivel';

export type Resposta<T> = { dados: T } | { erro: ErroApi; mensagem?: string };

export type ClienteApi = {
  getConta: () => Promise<Resposta<Conta>>;
  listEquipe: () => Promise<Resposta<{ contas: ContaDaEquipe[] }>>;
  createConta: (pedido: PedidoConta) => Promise<Resposta<ContaCriada>>;
  changePapel: (usuarioId: string, papel: PapelDaEquipe) => Promise<Resposta<{ conta: ContaDaEquipe }>>;
  getPainel: () => Promise<Resposta<Painel>>;
  listChamados: () => Promise<Resposta<{ chamados: ChamadoDaLista[] }>>;
  getChamado: (chamadoId: string) => Promise<Resposta<Chamado>>;
  listMensagens: (chamadoId: string) => Promise<Resposta<{ mensagens: MensagemChat[] }>>;
  sendMensagem: (chamadoId: string, envio: Pick<MensagemChat, 'mensagemId' | 'texto'>) => Promise<Resposta<{ mensagem: MensagemChat }>>;
  getDemonstracao: () => Promise<Resposta<Demonstracao>>;
  changeCenario: (cenario: CenarioDemonstracao) => Promise<Resposta<{ cenario: CenarioDemonstracao }>>;
  runComando: (acao: AcaoSensor) => Promise<Resposta<ResultadoComando>>;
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
