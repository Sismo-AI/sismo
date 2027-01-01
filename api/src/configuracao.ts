import type { MaquinaCadastrada } from './tipos.ts';
import { isObjeto, isTexto } from './validar.ts';

export const PRAZO_SERVICO_MS = 2_500;
export const PRAZO_COMPRA_MS = 15_000;

const VARIAVEIS = [
  'COGNITO_USER_POOL_ID',
  'COGNITO_CLIENT_ID',
  'CONTAS_TABELA_NOME',
  'SENSOR_LEITURA_FUNCAO_NOME',
  'TELA_ORIGEM',
  'MAQUINAS',
] as const;

type Variavel = (typeof VARIAVEIS)[number];

export type Configuracao = {
  userPoolId: string;
  clientId: string;
  tabelaContas: string;
  funcaoLeitura: string;
  origemDaTela: string;
  maquinas: MaquinaCadastrada[];
};

function toMaquina(valor: unknown): MaquinaCadastrada | null {
  if (!isObjeto(valor) || !isTexto(valor.empresaId) || !isTexto(valor.maquinaId) || !isTexto(valor.nome)) return null;
  return { empresaId: valor.empresaId, maquinaId: valor.maquinaId, nome: valor.nome };
}

function readJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

function readMaquinas(texto: string): MaquinaCadastrada[] {
  const lista = readJson(texto);
  const maquinas = Array.isArray(lista) ? lista.map(toMaquina) : [];
  const validas = maquinas.filter((maquina) => maquina !== null);
  const chaves = new Set(validas.map(({ empresaId, maquinaId }) => `${empresaId}/${maquinaId}`));
  if (validas.length === 0 || validas.length < maquinas.length || chaves.size < validas.length) {
    throw new Error('MAQUINAS precisa ser uma lista JSON, sem repetição, de itens com empresaId, maquinaId e nome.');
  }
  return validas;
}

function readOrigem(texto: string): string {
  if (!/^https?:\/\/[^*]+$/.test(texto) || !URL.canParse(texto) || new URL(texto).origin !== texto) {
    throw new Error('TELA_ORIGEM precisa ser só o endereço da tela, como https://tela.exemplo, sem barra no fim.');
  }
  return texto;
}

function readUserPoolId(texto: string): string {
  if (!/^[a-z]{2}(-[a-z]+)+-\d_[A-Za-z0-9]+$/.test(texto)) {
    throw new Error('COGNITO_USER_POOL_ID precisa ter a região e o código do grupo, como us-east-1_exemplo.');
  }
  return texto;
}

export function readConfiguracao(ambiente: Record<string, string | undefined>): Configuracao {
  const faltando = VARIAVEIS.filter((nome) => !ambiente[nome]?.trim());
  if (faltando.length > 0) throw new Error(`Configure as variáveis de ambiente: ${faltando.join(', ')}.`);
  const read = (nome: Variavel): string => ambiente[nome]?.trim() ?? '';
  return {
    userPoolId: readUserPoolId(read('COGNITO_USER_POOL_ID')),
    clientId: read('COGNITO_CLIENT_ID'),
    tabelaContas: read('CONTAS_TABELA_NOME'),
    funcaoLeitura: read('SENSOR_LEITURA_FUNCAO_NOME'),
    origemDaTela: readOrigem(read('TELA_ORIGEM')),
    maquinas: readMaquinas(read('MAQUINAS')),
  };
}
