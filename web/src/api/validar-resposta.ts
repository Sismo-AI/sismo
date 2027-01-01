import type { ChamadoAberto, Conta, Leitura, MaquinaPainel, Painel, Papel, Parte } from '../tipos.ts';

type Validador<T> = (dado: unknown) => dado is T;
type Campos = Record<string, unknown>;

const PAPEIS: Papel[] = ['administrador', 'comum', 'desenvolvedor'];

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
