import { Recusa } from './recusa.ts';
import type { Dependencias, Parte } from './tipos.ts';
import { withPrazo } from './with-prazo.ts';
import { getTipoErro } from './write-registro.ts';

export type Chamada<T> = {
  servico: 'sensor' | 'mandatos' | 'pagamentos' | 'agente' | 'historico' | 'vendedor' | 'conversa' | 'chat' | 'contas' | 'acesso';
  operacao: string;
  chamar: () => Promise<unknown>;
  toDados: (resposta: unknown) => T | null;
  prazoMs?: number;
};

type DependenciasChamada = Pick<Dependencias, 'prazoServicoMs' | 'writeRegistro'>;

export async function callServico<T>(chamada: Chamada<T>, { prazoServicoMs, writeRegistro }: DependenciasChamada): Promise<Parte<T>> {
  const { servico: servicoChamado, operacao, chamar, toDados, prazoMs = prazoServicoMs } = chamada;
  try {
    const dados = toDados(await withPrazo(chamar(), prazoMs));
    if (dados !== null) return { estado: 'disponivel', dados };
    writeRegistro({ evento: 'resposta_inesperada', servicoChamado, operacao });
  } catch (erro) {
    writeRegistro({ evento: 'servico_indisponivel', servicoChamado, operacao, tipo: getTipoErro(erro) });
  }
  return { estado: 'indisponivel' };
}

export function requireDados<T>(parte: Parte<T>): T {
  if (parte.estado === 'indisponivel') throw new Recusa('servico_indisponivel');
  return parte.dados;
}

export const requireServico = async <T>(chamada: Chamada<T>, dependencias: DependenciasChamada): Promise<T> =>
  requireDados(await callServico(chamada, dependencias));
