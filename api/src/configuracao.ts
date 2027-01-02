import type { MaquinaCadastrada } from './tipos.ts';
import { isObjeto, isTexto } from './validar.ts';

export const PRAZO_SERVICO_MS = 2_500;
export const PRAZO_COMPRA_MS = 15_000;
export const PRAZO_ACESSO_MS = 8_000;

const VARIAVEIS = [
  'COGNITO_USER_POOL_ID',
  'COGNITO_CLIENT_ID',
  'CONTAS_TABELA_NOME',
  'SENSOR_LEITURA_FUNCAO_NOME',
  'CONVERSAS_TABELA_NOME',
  'CHAT_RESPOSTA_FUNCAO_NOME',
  'TELA_ORIGEM',
  'MAQUINAS',
] as const;

const VARIAVEIS_DEMONSTRACAO = ['DEMONSTRACAO_MAQUINA_ID', 'SENSOR_COMANDO_FUNCAO_NOME', 'VENDEDOR_CENARIO_FUNCAO_NOME'] as const;

const VARIAVEIS_AVISOS = ['CONTAS_TABELA_NOME', 'AVISOS_TABELA_NOME', 'AVISOS_REMETENTE', 'TELA_ORIGEM', 'MAQUINAS'] as const;

type Variavel = (typeof VARIAVEIS)[number] | (typeof VARIAVEIS_AVISOS)[number] | (typeof VARIAVEIS_DEMONSTRACAO)[number];
type Leitor = (nome: Variavel) => string;

export type ConfiguracaoDemonstracao = { maquinaId: string; funcaoComando: string; funcaoCenario: string };

export type Configuracao = {
  userPoolId: string;
  clientId: string;
  tabelaContas: string;
  funcaoLeitura: string;
  tabelaConversas: string;
  funcaoResposta: string;
  origemDaTela: string;
  maquinas: MaquinaCadastrada[];
  demonstracao: ConfiguracaoDemonstracao | null;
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

function requireVariaveis(nomes: readonly Variavel[], read: Leitor): void {
  const faltando = nomes.filter((nome) => !read(nome));
  if (faltando.length > 0) throw new Error(`Configure as variáveis de ambiente: ${faltando.join(', ')}.`);
}

function readDemonstracao(read: Leitor, maquinas: MaquinaCadastrada[]): ConfiguracaoDemonstracao | null {
  if (VARIAVEIS_DEMONSTRACAO.every((nome) => !read(nome))) return null;
  requireVariaveis(VARIAVEIS_DEMONSTRACAO, read);
  const maquinaId = read('DEMONSTRACAO_MAQUINA_ID');
  if (maquinas.filter((maquina) => maquina.maquinaId === maquinaId).length !== 1) {
    throw new Error('DEMONSTRACAO_MAQUINA_ID precisa ser uma máquina de MAQUINAS, de uma empresa só.');
  }
  return { maquinaId, funcaoComando: read('SENSOR_COMANDO_FUNCAO_NOME'), funcaoCenario: read('VENDEDOR_CENARIO_FUNCAO_NOME') };
}

export type ConfiguracaoAvisos = Pick<Configuracao, 'tabelaContas' | 'origemDaTela' | 'maquinas'> & {
  tabelaAvisos: string;
  remetente: string;
};

type VariaveisDeAmbiente = Record<string, string | undefined>;

const createLeitor =
  (ambiente: VariaveisDeAmbiente): Leitor =>
  (nome) =>
    ambiente[nome]?.trim() ?? '';

export function readConfiguracaoChat(ambiente: VariaveisDeAmbiente): Pick<Configuracao, 'tabelaConversas'> {
  const read = createLeitor(ambiente);
  requireVariaveis(['CONVERSAS_TABELA_NOME'], read);
  return { tabelaConversas: read('CONVERSAS_TABELA_NOME') };
}

function readRemetente(texto: string): string {
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(texto)) throw new Error('AVISOS_REMETENTE precisa ser só um endereço de e-mail.');
  return texto;
}

export function readConfiguracaoAvisos(ambiente: VariaveisDeAmbiente): ConfiguracaoAvisos {
  const read = createLeitor(ambiente);
  requireVariaveis(VARIAVEIS_AVISOS, read);
  return {
    tabelaContas: read('CONTAS_TABELA_NOME'),
    tabelaAvisos: read('AVISOS_TABELA_NOME'),
    remetente: readRemetente(read('AVISOS_REMETENTE')),
    origemDaTela: readOrigem(read('TELA_ORIGEM')),
    maquinas: readMaquinas(read('MAQUINAS')),
  };
}

export function readConfiguracao(ambiente: VariaveisDeAmbiente): Configuracao {
  const read = createLeitor(ambiente);
  requireVariaveis(VARIAVEIS, read);
  const maquinas = readMaquinas(read('MAQUINAS'));
  return {
    userPoolId: readUserPoolId(read('COGNITO_USER_POOL_ID')),
    clientId: read('COGNITO_CLIENT_ID'),
    tabelaContas: read('CONTAS_TABELA_NOME'),
    funcaoLeitura: read('SENSOR_LEITURA_FUNCAO_NOME'),
    tabelaConversas: read('CONVERSAS_TABELA_NOME'),
    funcaoResposta: read('CHAT_RESPOSTA_FUNCAO_NOME'),
    origemDaTela: readOrigem(read('TELA_ORIGEM')),
    maquinas,
    demonstracao: readDemonstracao(read, maquinas),
  };
}
