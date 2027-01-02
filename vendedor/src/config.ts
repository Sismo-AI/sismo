import type { FacilitadorX402, ModoFacilitadorX402 } from './x402/tipos-x402.ts';
import type { PerfilLaudoDiagnostico } from './tipos.ts';

const PERFIS_LAUDO_VALIDOS: readonly PerfilLaudoDiagnostico[] = [
  'falha_5_dias',
  'falha_1_dia',
  'parafuso_solto',
  'rampa_transitoria',
  'diagnostico_incerto',
];

const PADRAO_ENDERECO_EVM = /^0x[a-fA-F0-9]{40}$/;

export interface ConfigVendedor {
  readonly tabelaDados?: string;
  readonly demonstracaoAtiva: boolean;
  readonly porta: number;
  readonly perfilLaudo: PerfilLaudoDiagnostico;
  readonly facilitadorModo: ModoFacilitadorX402;
  readonly facilitadorUrlPrimario?: string;
  readonly facilitadorUrlSecundario?: string;
  readonly facilitadorTimeoutMs?: number;
  readonly enderecosRecebedores: Readonly<Record<string, string>>;
}

export interface DependenciasVendedor {
  readonly config: ConfigVendedor;
  readonly facilitador?: FacilitadorX402;
}

function readStringOpcional(env: NodeJS.ProcessEnv, chave: string): string | undefined {
  const valor = env[chave]?.trim();
  return valor && valor.length > 0 ? valor : undefined;
}

function validateUrlHttp(chave: string, valor: string): string {
  let parsed: URL;
  try {
    parsed = new URL(valor);
  } catch {
    throw new Error(`Variável ${chave} não é uma URL válida.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Variável ${chave} deve usar protocolo http ou https.`);
  }
  return parsed.toString();
}

function readEnderecoRecebedor(env: NodeJS.ProcessEnv, chave: string): string {
  const valor = readStringOpcional(env, chave);
  if (!valor || !PADRAO_ENDERECO_EVM.test(valor)) {
    throw new Error(`Variável ${chave} ausente ou inválida (esperado endereço EVM 0x com 40 dígitos hexadecimais).`);
  }
  return valor;
}

function readPorta(env: NodeJS.ProcessEnv): number {
  const bruto = readStringOpcional(env, 'VENDEDOR_PORTA');
  if (!bruto) {
    return 3001;
  }
  const porta = Number(bruto);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error('Variável VENDEDOR_PORTA deve ser um inteiro entre 1 e 65535.');
  }
  return porta;
}

function readPerfilLaudo(env: NodeJS.ProcessEnv): PerfilLaudoDiagnostico {
  const bruto = readStringOpcional(env, 'VENDEDOR_PERFIL_LAUDO');
  if (!bruto) {
    return 'falha_5_dias';
  }
  if (!(PERFIS_LAUDO_VALIDOS as readonly string[]).includes(bruto)) {
    throw new Error(`Variável VENDEDOR_PERFIL_LAUDO inválida: ${bruto}.`);
  }
  return bruto as PerfilLaudoDiagnostico;
}

function readTimeoutMs(env: NodeJS.ProcessEnv): number | undefined {
  const bruto = readStringOpcional(env, 'X402_FACILITADOR_TIMEOUT_MS');
  if (!bruto) {
    return undefined;
  }
  const timeoutMs = Number(bruto);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) {
    throw new Error('Variável X402_FACILITADOR_TIMEOUT_MS deve ser um inteiro positivo.');
  }
  return timeoutMs;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ConfigVendedor {
  const tabelaDados = readStringOpcional(env, 'VENDEDOR_TABELA_DADOS');
  const demonstracaoAtiva = readStringOpcional(env, 'VENDEDOR_DEMONSTRACAO_ATIVA') === 'true';
  const porta = readPorta(env);
  const perfilLaudo = readPerfilLaudo(env);
  const facilitadorModoBruto = readStringOpcional(env, 'X402_FACILITADOR_MODO');

  if (facilitadorModoBruto !== 'http' && facilitadorModoBruto !== 'memoria') {
    throw new Error('Variável X402_FACILITADOR_MODO deve ser "http" ou "memoria".');
  }

  let facilitadorUrlPrimario: string | undefined;
  let facilitadorUrlSecundario: string | undefined;
  if (facilitadorModoBruto === 'http') {
    const urlPrimarioBruta = readStringOpcional(env, 'X402_FACILITADOR_URL');
    if (!urlPrimarioBruta) {
      throw new Error('Variável X402_FACILITADOR_URL é obrigatória quando X402_FACILITADOR_MODO=http.');
    }
    facilitadorUrlPrimario = validateUrlHttp('X402_FACILITADOR_URL', urlPrimarioBruta);

    const urlSecundarioBruta = readStringOpcional(env, 'X402_FACILITADOR_URL_SECUNDARIO');
    if (urlSecundarioBruta) {
      facilitadorUrlSecundario = validateUrlHttp('X402_FACILITADOR_URL_SECUNDARIO', urlSecundarioBruta);
    }
  }

  const facilitadorTimeoutMs = readTimeoutMs(env);
  const enderecosRecebedores: Record<string, string> = {
    'forn-manutencao': readEnderecoRecebedor(env, 'VENDEDOR_RECEBEDOR_FORN_MANUTENCAO'),
    'forn-rolamentos': readEnderecoRecebedor(env, 'VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS'),
  };

  return {
    tabelaDados,
    demonstracaoAtiva,
    porta,
    perfilLaudo,
    facilitadorModo: facilitadorModoBruto,
    facilitadorUrlPrimario,
    facilitadorUrlSecundario,
    facilitadorTimeoutMs,
    enderecosRecebedores,
  };
}
