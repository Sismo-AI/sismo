import type {
  AcaoAprovacao,
  Aprovacao,
  Autorizacao,
  AvisoAgente,
  ChamadoAberto,
  Conta,
  EstadoAprovacao,
  Fornecedor,
  Gastos,
  Leitura,
  Limites,
  ListaAprovacoes,
  MaquinaPainel,
  Painel,
  Papel,
  Parte,
  ResultadoDecisao,
  SituacaoCompra,
} from '../tipos.ts';

type Validador<T> = (dado: unknown) => dado is T;
type Campos = Record<string, unknown>;

const PAPEIS: Papel[] = ['administrador', 'comum', 'desenvolvedor'];

const ESTADOS: EstadoAprovacao[] = ['pendente', 'aprovada', 'recusada', 'expirada', 'usada'];
const COMPRAS: SituacaoCompra[] = ['concluida', 'conferindo', 'nao_concluida', 'indisponivel'];
const ACOES: AcaoAprovacao[] = ['decidir', 'concluir', 'pedir_de_novo', 'reabrir', 'nenhuma'];
const MOTIVOS: Aprovacao['motivo'][] = ['acima_do_limite_por_compra', 'orcamento_excedido'];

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
