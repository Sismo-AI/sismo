export type Papel = 'administrador' | 'comum' | 'desenvolvedor';

export type Identidade = {
  empresaId: string;
  usuarioId: string;
};

export type Conta = Identidade & {
  nome: string;
  email: string;
  papel: Papel;
};

export type Maquina = {
  empresaId: string;
  maquinaId: string;
};

export type MaquinaCadastrada = Maquina & { nome: string };

export type Leitura = Maquina & {
  medidoEm: string;
  medida: { grandeza: 'vibracao_rms_mm_s'; valor: number; limiteNormal: number };
  normal: boolean;
};

export type Parte<T> = { estado: 'disponivel'; dados: T } | { estado: 'indisponivel' };

export type ResultadoLogin = { identidade: Identidade } | { erro: 'token_invalido' };

export type VerificadorToken = (token: string) => Promise<ResultadoLogin>;

export type RepositorioContas = {
  getConta: (identidade: Identidade) => Promise<Conta | null>;
  listContas: (empresaId: string) => Promise<Conta[]>;
};

export type AcaoSensor = 'simular_falha' | 'normalizar';

export type CenarioDemonstracao = 'reparo_concluido' | 'compra_bloqueada' | 'confirmacao_perdida';

export type ServicoSensor = {
  readLeitura: (maquina: Maquina) => Promise<unknown>;
  listLeituras: (maquina: Maquina) => Promise<unknown>;
  runComando: (comando: Maquina & { acao: AcaoSensor }) => Promise<unknown>;
};

export type ServicoVendedor = {
  changeCenario: (pedido: { cenario: CenarioDemonstracao }) => Promise<unknown>;
};

export type Fornecedor = { fornecedorId: string; nome: string };

export type Autorizacao = Maquina & {
  autorizacaoId: string;
  limitePorCompraCentavos: number;
  orcamentoTotalCentavos: number;
  fornecedores: Fornecedor[];
  validaAte: string;
  estado: 'ativa' | 'revogada' | 'expirada';
};

export type PedidoAutorizacao = Maquina &
  Pick<Autorizacao, 'limitePorCompraCentavos' | 'orcamentoTotalCentavos' | 'fornecedores' | 'validaAte'> & { usuarioId: string };

export type Saldo = { empresaId: string; autorizacaoId: string; gastoCentavos: number; reservadoCentavos: number };

export type Aprovacao = Maquina & {
  aprovacaoId: string;
  chaveCompra: string;
  fornecedorId: string;
  descricao: string;
  valorCentavos: number;
  motivo: 'acima_do_limite_por_compra' | 'orcamento_excedido';
  criadaEm: string;
  expiraEm: string;
  estado: 'pendente' | 'aprovada' | 'recusada' | 'expirada' | 'usada';
  motivoRecusa?: string;
  reabertaEm?: string;
};

export type PedidoDecisao = Identidade & { aprovacaoId: string; decisao: 'aprovar' | 'recusar'; motivoRecusa?: string };

export type EstadoCompra = 'confirmada' | 'pendente' | 'recusada' | 'aguardando_aprovacao';

export type CompraDoChamado = { chaveCompra: string | null; estado: EstadoCompra; atualizadoEm: string };

export type MotivoRetomada = 'compra_retomada' | 'aprovacao_recusada' | 'aprovacao_vencida' | 'compra_reaberta';

export type AvisoRetomada = Maquina & { eventoId: string; chamadoId: string } & (
    { motivo: MotivoRetomada; chaveCompra: string } | { motivo: 'maquina_normalizada' }
  );

export type EtapaChamado =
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

export type EventoChamado = Maquina & {
  eventoId: string;
  chamadoId: string;
  instante: string;
  etapa: EtapaChamado;
  descricao: string;
  estado?: string;
  fornecedorId?: string;
  valorCentavos?: number;
  trechoManual?: { documento: string; pagina: number; texto: string };
  contaDecisao?: { custoParadaCentavos: number; custoReparoCentavos: number; prazoHoras: number };
};

export type RepositorioHistorico = {
  listEventos: (consulta: { empresaId: string; chamadoId?: string }) => Promise<unknown>;
};

export type ServicoMandatos = {
  readAutorizacao: (maquina: Maquina) => Promise<unknown>;
  createAutorizacao: (pedido: PedidoAutorizacao) => Promise<unknown>;
  listAprovacoes: (consulta: { empresaId: string }) => Promise<unknown>;
  decideAprovacao: (pedido: PedidoDecisao) => Promise<unknown>;
  reopenAprovacao: (pedido: Identidade & { aprovacaoId: string }) => Promise<unknown>;
};

export type ServicoPagamentos = {
  readSaldo: (consulta: { empresaId: string; autorizacaoId: string }) => Promise<unknown>;
  listFornecedores: (consulta: { empresaId: string }) => Promise<unknown>;
  listCompras: (consulta: { empresaId: string; chamadoId: string }) => Promise<unknown>;
  resumeCompra: (pedido: { empresaId: string; aprovacaoId: string }) => Promise<unknown>;
};

export type ServicoAgente = {
  continueChamado: (chamada: { tipo: 'retomada'; dados: AvisoRetomada }) => Promise<unknown>;
};

export type ChaveMensagem = { empresaId: string; chamadoId: string; mensagemId: string };

export type MensagemGuardada = ChaveMensagem & {
  maquinaId: string;
  usuarioId: string;
  autorNome: string;
  texto: string;
  criadaEm: string;
  tentativaEm: string;
  estado: 'processando' | 'respondida' | 'falhou';
  resposta?: string;
};

export type PedidoResposta = ChaveMensagem & { tentativaEm: string };

export type RepositorioConversa = {
  listMensagens: (consulta: { empresaId: string; chamadoId: string }) => Promise<MensagemGuardada[]>;
  getMensagem: (chave: ChaveMensagem) => Promise<MensagemGuardada | null>;
  createMensagem: (mensagem: MensagemGuardada) => Promise<boolean>;
  restartMensagem: (mensagem: MensagemGuardada, tentativaEm: string) => Promise<boolean>;
  saveResposta: (chave: ChaveMensagem, resposta: string) => Promise<boolean>;
  markFalhou: (pedido: PedidoResposta) => Promise<boolean>;
};

export type ServicoChat = { startResposta: (pedido: PedidoResposta) => Promise<unknown> };

export type MensagemChat = ChaveMensagem & {
  usuarioId: string;
  maquinaId: string;
  texto: string;
  anteriores: { autor: 'usuario' | 'agente'; texto: string }[];
};

export type Registro = { evento: string } & Record<string, unknown>;

export type PapelDaEquipe = Exclude<Papel, 'desenvolvedor'>;

export type ContaDaEquipe = Conta & { papel: PapelDaEquipe };

export type AcessoCriado = { usuarioId: string; empresaId: string | null; isNovo: boolean; isSenhaPendente: boolean };

export type ServicoAcesso = {
  createAcesso: (pedido: { empresaId: string; email: string }) => Promise<AcessoCriado | 'email_recusado'>;
  sendSenha: (email: string) => Promise<void>;
};

export type ResultadoPapel = 'mudou' | 'equipe_mudou' | 'ultimo_administrador';

export type RepositorioEquipe = {
  createConta: (conta: ContaDaEquipe) => Promise<'criada' | 'ja_existe'>;
  changePapel: (mudanca: Identidade & { papel: PapelDaEquipe }) => Promise<ResultadoPapel>;
};

export type Dependencias = {
  verifyToken: VerificadorToken;
  contas: RepositorioContas;
  equipe: RepositorioEquipe;
  acesso: ServicoAcesso;
  sensor: ServicoSensor;
  historico: RepositorioHistorico;
  mandatos: ServicoMandatos;
  pagamentos: ServicoPagamentos;
  agente: ServicoAgente;
  vendedor: ServicoVendedor;
  conversa: RepositorioConversa;
  chat: ServicoChat;
  demonstracao: { maquinaId: string } | null;
  maquinas: MaquinaCadastrada[];
  origemDaTela: string;
  prazoServicoMs: number;
  prazoCompraMs: number;
  getAgora: () => Date;
  writeRegistro: (registro: Registro) => void;
};

export type DependenciasChat = Pick<Dependencias, 'conversa' | 'prazoServicoMs' | 'getAgora' | 'writeRegistro'> & {
  agente: { answerChat: (chamada: { tipo: 'chat'; dados: MensagemChat }) => Promise<unknown> };
};

export type MarcaAviso = { empresaId: string; usuarioId: string; momento: string; avisoId: string; prazoEm: string };

export type RepositorioAvisos = {
  claimEnvio: (marca: MarcaAviso, agora: string) => Promise<'reservado' | 'enviado' | 'em_andamento'>;
  markEnviado: (marca: MarcaAviso) => Promise<void>;
  markFalhou: (marca: MarcaAviso) => Promise<void>;
};

export type Correio = { sendEmail: (email: { para: string; assunto: string; texto: string; html: string }) => Promise<void> };

export type DependenciasAvisos = Pick<Dependencias, 'maquinas' | 'origemDaTela' | 'getAgora' | 'writeRegistro'> & {
  contas: Pick<RepositorioContas, 'listContas'>;
  avisos: RepositorioAvisos;
  correio: Correio;
  wait: (ms: number) => Promise<void>;
};

export type Ambiente = {
  Variables: { conta: Conta };
};
