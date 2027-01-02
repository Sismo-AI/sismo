import type {
  AcaoAprovacao,
  Aprovacao,
  Autorizacao,
  AvisoAgente,
  CenarioDemonstracao,
  Chamado,
  ChamadoAberto,
  ChamadoDaLista,
  CompraChamado,
  Demonstracao,
  ResultadoComando,
  Conta,
  ContaCriada,
  ContaDaEquipe,
  EstadoAprovacao,
  EtapaChamado,
  Fornecedor,
  Gastos,
  Leitura,
  Limites,
  ListaAprovacoes,
  MaquinaPainel,
  MensagemChat,
  Painel,
  Papel,
  Parte,
  ResultadoDecisao,
  SituacaoChamado,
  SituacaoCompra,
} from '../tipos.ts';

type Validador<T> = (dado: unknown) => dado is T;
type Campos = Record<string, unknown>;

const PAPEIS: Papel[] = ['administrador', 'comum', 'desenvolvedor'];

const ESTADOS: EstadoAprovacao[] = ['pendente', 'aprovada', 'recusada', 'expirada', 'usada'];
const COMPRAS: SituacaoCompra[] = ['concluida', 'conferindo', 'nao_concluida', 'indisponivel'];
const ACOES: AcaoAprovacao[] = ['decidir', 'concluir', 'pedir_de_novo', 'reabrir', 'nenhuma'];
const MOTIVOS: Aprovacao['motivo'][] = ['acima_do_limite_por_compra', 'orcamento_excedido'];

const SITUACOES: SituacaoChamado[] = [
  'resolvido',
  'esperando_aprovacao',
  'falta_concluir',
  'precisa_de_uma_pessoa',
  'aprovacao_vencida',
  'conferindo_pagamento',
  'reparo_agendado',
  'em_andamento',
];
const ETAPAS: EtapaChamado['etapa'][] = [
  'alerta',
  'manual',
  'decisao',
  'verificacao',
  'aprovacao',
  'reserva',
  'pagamento',
  'confirmacao',
  'entrega',
  'normalizacao',
  'precisa_de_uma_pessoa',
];
const ESTADOS_APROVACAO: NonNullable<CompraChamado['aprovacao']>[] = [...ESTADOS, 'reaberta', 'indisponivel'];
const TIPOS: CompraChamado['tipo'][] = ['diagnostico', 'peca', 'tecnico'];
const ESTADOS_COMPRA: CompraChamado['estado'][] = ['confirmada', 'pendente', 'recusada', 'aguardando_aprovacao'];

const CENARIOS: CenarioDemonstracao[] = ['reparo_concluido', 'compra_bloqueada', 'confirmacao_perdida'];
const RESULTADOS: ResultadoComando['resultado'][] = ['alerta_enviado', 'alerta_ja_enviado', 'normalizada', 'ja_normal'];

const isUmDe = <T>(opcoes: T[], dado: unknown): boolean => opcoes.some((opcao) => opcao === dado);
const isCampos = (dado: unknown): dado is Campos => typeof dado === 'object' && dado !== null;
const isTexto = (dado: unknown): dado is string => typeof dado === 'string' && dado !== '';
const isNumero = (dado: unknown): dado is number => typeof dado === 'number' && Number.isFinite(dado);
const isInstante = (dado: unknown): dado is string => isTexto(dado) && !Number.isNaN(Date.parse(dado));

const isListaDe =
  <T>(isItem: Validador<T>) =>
  (dado: unknown): dado is T[] =>
    Array.isArray(dado) && dado.every(isItem);

const isParteDe =
  <T>(isDado: Validador<T>) =>
  (dado: unknown): dado is Parte<T> =>
    isCampos(dado) && (dado.estado === 'indisponivel' || (dado.estado === 'disponivel' && isDado(dado.dados)));

const isLeitura = (dado: unknown): dado is Leitura =>
  isCampos(dado) &&
  isInstante(dado.medidoEm) &&
  typeof dado.normal === 'boolean' &&
  isCampos(dado.medida) &&
  isNumero(dado.medida.valor) &&
  isNumero(dado.medida.limiteNormal);

const isChamadoOuNada = (dado: unknown): dado is ChamadoAberto | null =>
  dado === null || (isCampos(dado) && isTexto(dado.chamadoId) && isInstante(dado.abertoEm));

const isMaquina = (dado: unknown): dado is MaquinaPainel =>
  isCampos(dado) &&
  isTexto(dado.maquinaId) &&
  isTexto(dado.nome) &&
  isParteDe(isLeitura)(dado.leitura) &&
  (dado.ultimaHora === undefined || isParteDe(isListaDe(isLeitura))(dado.ultimaHora)) &&
  (dado.chamado === undefined || isParteDe(isChamadoOuNada)(dado.chamado));

export const isPainel = (dado: unknown): dado is Painel => isCampos(dado) && isListaDe(isMaquina)(dado.maquinas);

export const isConta = (dado: unknown): dado is Conta =>
  isCampos(dado) && isTexto(dado.nome) && isTexto(dado.email) && PAPEIS.some((papel) => papel === dado.papel);

const isFornecedor = (dado: unknown): dado is Fornecedor => isCampos(dado) && isTexto(dado.fornecedorId) && isTexto(dado.nome);

const isAutorizacao = (dado: unknown): dado is Autorizacao =>
  isCampos(dado) &&
  isTexto(dado.autorizacaoId) &&
  isTexto(dado.maquinaId) &&
  isNumero(dado.limitePorCompraCentavos) &&
  isNumero(dado.orcamentoTotalCentavos) &&
  isListaDe(isFornecedor)(dado.fornecedores) &&
  isInstante(dado.validaAte) &&
  isUmDe(['ativa', 'expirada'], dado.estado);

const isGastos = (dado: unknown): dado is Gastos => isCampos(dado) && isNumero(dado.gastoCentavos) && isNumero(dado.reservadoCentavos);

export const isLimites = (dado: unknown): dado is Limites =>
  isCampos(dado) &&
  (dado.autorizacao === null ? dado.gastos === null : isAutorizacao(dado.autorizacao) && isParteDe(isGastos)(dado.gastos));

const isContaDaEquipe = (dado: unknown): dado is ContaDaEquipe =>
  isConta(dado) && dado.papel !== 'desenvolvedor' && 'usuarioId' in dado && isTexto(dado.usuarioId);

export const isEquipe = (dado: unknown): dado is { contas: ContaDaEquipe[] } => isCampos(dado) && isListaDe(isContaDaEquipe)(dado.contas);

export const isContaMudada = (dado: unknown): dado is { conta: ContaDaEquipe } => isCampos(dado) && isContaDaEquipe(dado.conta);

export const isContaCriada = (dado: unknown): dado is ContaCriada =>
  isContaMudada(dado) && 'senhaEnviada' in dado && typeof dado.senhaEnviada === 'boolean';

export const isListaFornecedores = (dado: unknown): dado is { fornecedores: Fornecedor[] } =>
  isCampos(dado) && isListaDe(isFornecedor)(dado.fornecedores);

export const isAutorizacaoCriada = (dado: unknown): dado is { autorizacao: Autorizacao } =>
  isCampos(dado) && isAutorizacao(dado.autorizacao);

const isCompraOuNada = (dado: unknown): boolean => dado === null || isUmDe(COMPRAS, dado);

const isAprovacao = (dado: unknown): dado is Aprovacao =>
  isCampos(dado) &&
  [dado.aprovacaoId, dado.chamadoId, dado.maquinaNome, dado.fornecedorNome, dado.descricao].every(isTexto) &&
  isNumero(dado.valorCentavos) &&
  isUmDe(MOTIVOS, dado.motivo) &&
  isInstante(dado.criadaEm) &&
  isInstante(dado.expiraEm) &&
  isUmDe(ESTADOS, dado.estado) &&
  (dado.motivoRecusa === undefined || isTexto(dado.motivoRecusa)) &&
  (dado.reabertaEm === undefined || isInstante(dado.reabertaEm)) &&
  isCompraOuNada(dado.compra) &&
  isUmDe(ACOES, dado.acao) &&
  isUmDe([null, 'aprovar', 'recusar'], dado.decisaoRepetivel);

export const isListaAprovacoes = (dado: unknown): dado is ListaAprovacoes =>
  isCampos(dado) && isInstante(dado.agora) && isListaDe(isAprovacao)(dado.aprovacoes);

export const isResultadoDecisao = (dado: unknown): dado is ResultadoDecisao =>
  isCampos(dado) && isUmDe(ESTADOS, dado.estado) && isCompraOuNada(dado.compra) && typeof dado.agenteAvisado === 'boolean';

export const isAvisoAgente = (dado: unknown): dado is AvisoAgente => isCampos(dado) && dado.agenteAvisado === true;

export const readMensagem = (dado: unknown): { mensagem?: string } =>
  isCampos(dado) && isTexto(dado.mensagem) ? { mensagem: dado.mensagem } : {};

const isOpcional = (dado: unknown, isDado: (dado: unknown) => boolean): boolean => dado === undefined || isDado(dado);

const isChamadoDaLista = (dado: unknown): dado is ChamadoDaLista =>
  isCampos(dado) &&
  isTexto(dado.chamadoId) &&
  isTexto(dado.maquinaNome) &&
  isInstante(dado.abertoEm) &&
  (dado.resolvidoEm === null || isInstante(dado.resolvidoEm));

export const isListaChamados = (dado: unknown): dado is { chamados: ChamadoDaLista[] } =>
  isCampos(dado) && isListaDe(isChamadoDaLista)(dado.chamados);

const isTrecho = (dado: unknown): boolean => isCampos(dado) && isTexto(dado.documento) && isNumero(dado.pagina) && isTexto(dado.texto);

const isContaDecisao = (dado: unknown): boolean =>
  isCampos(dado) && [dado.custoParadaCentavos, dado.custoReparoCentavos, dado.prazoHoras].every(isNumero);

const isEtapa = (dado: unknown): dado is EtapaChamado =>
  isCampos(dado) &&
  isTexto(dado.eventoId) &&
  isInstante(dado.instante) &&
  isUmDe(ETAPAS, dado.etapa) &&
  isTexto(dado.descricao) &&
  isOpcional(dado.estado, isTexto) &&
  isOpcional(dado.fornecedorNome, isTexto) &&
  isOpcional(dado.valorCentavos, isNumero) &&
  isOpcional(dado.trechoManual, isTrecho) &&
  isOpcional(dado.contaDecisao, isContaDecisao);

const isDiagnostico = (dado: unknown): boolean =>
  isCampos(dado) &&
  isTexto(dado.causaProvavel) &&
  isNumero(dado.confianca) &&
  isNumero(dado.diasAteFalha) &&
  typeof dado.precisaPeca === 'boolean' &&
  isOpcional(dado.codigoPeca, isTexto);

const isEntrega = (dado: unknown): boolean =>
  isCampos(dado) &&
  isTexto(dado.comprovanteId) &&
  isInstante(dado.entregueEm) &&
  isOpcional(dado.previsaoEntregaEm, isInstante) &&
  isOpcional(dado.agendadoPara, isInstante) &&
  isOpcional(dado.diagnostico, isDiagnostico);

const isTransacao = (dado: unknown): boolean => isTexto(dado) && /^0x[0-9a-fA-F]{64}$/.test(dado);

const isCompraChamado = (dado: unknown): dado is CompraChamado =>
  isCampos(dado) &&
  isUmDe(TIPOS, dado.tipo) &&
  isUmDe(ESTADOS_COMPRA, dado.estado) &&
  [dado.descricao, dado.fornecedorNome, dado.motivo].every(isTexto) &&
  isNumero(dado.valorCentavos) &&
  isInstante(dado.atualizadoEm) &&
  (dado.aprovacao === null || isUmDe(ESTADOS_APROVACAO, dado.aprovacao)) &&
  isOpcional(dado.txHash, isTransacao) &&
  isOpcional(dado.entrega, isEntrega);

const isSituacaoChamado = (dado: unknown): dado is SituacaoChamado => isUmDe(SITUACOES, dado);

export const isChamado = (dado: unknown): dado is Chamado =>
  isCampos(dado) &&
  isChamadoDaLista(dado) &&
  isParteDe(isSituacaoChamado)((dado as Campos).situacao) &&
  isListaDe(isEtapa)((dado as Campos).etapas) &&
  isParteDe(isListaDe(isCompraChamado))((dado as Campos).compras);

export const isDemonstracao = (dado: unknown): dado is Demonstracao => isCampos(dado) && isTexto(dado.maquinaNome);

export const isCenario = (dado: unknown): dado is { cenario: CenarioDemonstracao } => isCampos(dado) && isUmDe(CENARIOS, dado.cenario);

export const isResultadoComando = (dado: unknown): dado is ResultadoComando =>
  isCampos(dado) &&
  isUmDe(RESULTADOS, dado.resultado) &&
  isOpcional(dado.agenteAvisado, (valor) => valor === null || typeof valor === 'boolean');

const isMensagem = (dado: unknown): dado is MensagemChat =>
  isCampos(dado) &&
  isTexto(dado.mensagemId) &&
  isTexto(dado.autorNome) &&
  isTexto(dado.texto) &&
  isInstante(dado.criadaEm) &&
  (dado.estado === 'respondida' ? isTexto(dado.resposta) : dado.estado === 'processando' || dado.estado === 'falhou');

export const isListaMensagens = (dado: unknown): dado is { mensagens: MensagemChat[] } =>
  isCampos(dado) && isListaDe(isMensagem)(dado.mensagens);

export const isMensagemEnviada = (dado: unknown): dado is { mensagem: MensagemChat } => isCampos(dado) && isMensagem(dado.mensagem);
