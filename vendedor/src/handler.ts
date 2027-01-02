import { handle, type LambdaEvent } from 'hono/aws-lambda';
import { createApp } from './app.ts';
import { loadConfig, type ConfigVendedor } from './config.ts';
import { createRepositorioDynamo } from './repositorio-dynamodb.ts';
import { createRepositorioEntregasEmMemoria } from './repositorio-entregas.ts';
import { changeCenarioDemonstracao, createRepositorioCenarioEmMemoria } from './simulacao.ts';
import type { CenarioDemonstracao, ErroCenarioDemonstracao, RepositorioCenarioDemonstracao, RepositorioEntregas } from './tipos.ts';
import { createFacilitador } from './x402/facilitador.ts';
import type { FacilitadorX402 } from './x402/tipos-x402.ts';

export type RespostaTrocaCenarioLambda =
  { readonly cenario: CenarioDemonstracao } | { readonly ok: false; readonly erro: ErroCenarioDemonstracao; readonly mensagem: string };

export interface OpcoesHandlerVendedor {
  readonly config: ConfigVendedor;
  readonly repositorioCenario?: RepositorioCenarioDemonstracao;
  readonly repositorioEntregas?: RepositorioEntregas;
  readonly facilitador?: FacilitadorX402;
  readonly obterAgora?: () => Date;
}

function isEventoHttpLambda(evento: unknown): evento is LambdaEvent {
  if (typeof evento !== 'object' || evento === null || Array.isArray(evento)) {
    return false;
  }
  const contexto = (evento as { requestContext?: unknown }).requestContext;
  if (typeof contexto !== 'object' || contexto === null || Array.isArray(contexto)) {
    return false;
  }
  const http = (contexto as { http?: unknown }).http;
  return typeof http === 'object' && http !== null && !Array.isArray(http);
}

export function createHandlerVendedor(opcoes: OpcoesHandlerVendedor) {
  const { config } = opcoes;
  if (config.facilitadorModo === 'http' && !config.tabelaDados && (!opcoes.repositorioCenario || !opcoes.repositorioEntregas)) {
    throw new Error('Variável VENDEDOR_TABELA_DADOS é obrigatória quando X402_FACILITADOR_MODO=http.');
  }
  const repositorioDynamo = config.tabelaDados ? createRepositorioDynamo(config.tabelaDados, undefined, opcoes.obterAgora) : undefined;
  const repositorioCenario = opcoes.repositorioCenario ?? repositorioDynamo ?? createRepositorioCenarioEmMemoria();
  const repositorioEntregas = opcoes.repositorioEntregas ?? repositorioDynamo ?? createRepositorioEntregasEmMemoria();
  const facilitador =
    opcoes.facilitador ??
    createFacilitador({
      modo: config.facilitadorModo,
      urlPrimario: config.facilitadorUrlPrimario,
      urlSecundario: config.facilitadorUrlSecundario,
      timeoutMs: config.facilitadorTimeoutMs,
    });

  const app = createApp({
    repositorioCenario,
    repositorioEntregas,
    facilitador,
    enderecosRecebedores: config.enderecosRecebedores,
    perfilLaudo: config.perfilLaudo,
    obterAgora: opcoes.obterAgora,
  });

  const handlerHttp = handle(app);

  return async (evento: unknown): Promise<unknown> => {
    if (isEventoHttpLambda(evento)) {
      return handlerHttp(evento);
    }
    const resultado = await changeCenarioDemonstracao(evento, {
      demonstracaoAtiva: config.demonstracaoAtiva,
      repositorio: repositorioCenario,
    });
    if (resultado.ok) {
      return { cenario: resultado.cenario } satisfies RespostaTrocaCenarioLambda;
    }
    return {
      ok: false,
      erro: resultado.erro,
      mensagem: resultado.mensagem,
    } satisfies RespostaTrocaCenarioLambda;
  };
}

let handlerPadrao: ((evento: unknown) => Promise<unknown>) | undefined;

export async function handler(evento: unknown): Promise<unknown> {
  if (!handlerPadrao) {
    handlerPadrao = createHandlerVendedor({ config: loadConfig() });
  }
  return handlerPadrao(evento);
}
