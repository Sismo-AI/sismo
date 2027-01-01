import { callServico, requireDados } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Aprovacao, CompraDoChamado, Conta, Dependencias, Parte } from '../tipos.ts';
import { toListaFornecedores } from '../autorizacoes/to-autorizacao.ts';
import {
  getAcao,
  getDecisaoRepetivel,
  getSituacaoCompra,
  isVencida,
  needsCompra,
  type Acao,
  type Decisao,
  type SituacaoCompra,
} from './get-acao.ts';
import { toListaAprovacoes, toListaCompras } from './to-aprovacao.ts';

export type AprovacaoDaTela = Omit<Aprovacao, 'empresaId'> & {
  chamadoId: string;
  maquinaNome: string;
  fornecedorNome: string;
  compra: SituacaoCompra | null;
  acao: Acao;
  decisaoRepetivel: Decisao | null;
};

export const getChamadoId = ({ chaveCompra }: Pick<Aprovacao, 'chaveCompra'>): string => chaveCompra.slice(0, chaveCompra.indexOf(':'));

const sortPorData = (aprovacoes: Aprovacao[]): Aprovacao[] =>
  aprovacoes.toSorted((a, b) => Date.parse(b.criadaEm) - Date.parse(a.criadaEm));

export const keepUltimas = (aprovacoes: Aprovacao[]): Aprovacao[] => {
  const ordenadas = sortPorData(aprovacoes);
  return ordenadas.filter((item, posicao) => ordenadas.findIndex(({ chaveCompra }) => chaveCompra === item.chaveCompra) === posicao);
};

export const readListaAprovacoes = ({ empresaId }: Conta, dependencias: Dependencias): Promise<Parte<Aprovacao[]>> =>
  callServico(
    {
      servico: 'mandatos',
      operacao: 'listar_aprovacoes',
      chamar: () => dependencias.mandatos.listAprovacoes({ empresaId }),
      toDados: (resposta) => toListaAprovacoes(resposta)?.filter((aprovacao) => aprovacao.empresaId === empresaId) ?? null,
    },
    dependencias,
  );

export const listAprovacoes = async (conta: Conta, dependencias: Dependencias): Promise<Aprovacao[]> =>
  requireDados(await readListaAprovacoes(conta, dependencias));

export const readComprasComo = <T>(
  { empresaId, chamadoId }: { empresaId: string; chamadoId: string },
  toDados: (resposta: unknown) => T | null,
  dependencias: Dependencias,
): Promise<Parte<T>> =>
  callServico(
    {
      servico: 'pagamentos',
      operacao: 'compras_do_chamado',
      chamar: () => dependencias.pagamentos.listCompras({ empresaId, chamadoId }),
      toDados,
    },
    dependencias,
  );

export const readCompras = (empresaId: string, chamadoId: string, dependencias: Dependencias): Promise<Parte<CompraDoChamado[]>> =>
  readComprasComo({ empresaId, chamadoId }, toListaCompras, dependencias);

export function findSituacao(aprovacao: Aprovacao, compras: Parte<CompraDoChamado[]> | undefined): SituacaoCompra | null {
  if (!needsCompra(aprovacao)) return null;
  if (compras?.estado !== 'disponivel') return 'indisponivel';
  return getSituacaoCompra(compras.dados.find(({ chaveCompra }) => chaveCompra === aprovacao.chaveCompra)?.estado);
}

export async function readNomes({ empresaId }: Conta, dependencias: Dependencias): Promise<Map<string, string>> {
  const parte = await callServico(
    {
      servico: 'pagamentos',
      operacao: 'fornecedores',
      chamar: () => dependencias.pagamentos.listFornecedores({ empresaId }),
      toDados: toListaFornecedores,
    },
    dependencias,
  );
  return new Map(parte.estado === 'disponivel' ? parte.dados.map(({ fornecedorId, nome }) => [fornecedorId, nome]) : []);
}

export async function readAprovacoes(conta: Conta, dependencias: Dependencias): Promise<AprovacaoDaTela[]> {
  const [todas, nomes] = await Promise.all([listAprovacoes(conta, dependencias), readNomes(conta, dependencias)]);
  const aprovacoes = keepUltimas(todas);
  const chamados = [...new Set(aprovacoes.filter(needsCompra).map(getChamadoId))];
  const compras = new Map(
    await Promise.all(chamados.map(async (id) => [id, await readCompras(conta.empresaId, id, dependencias)] as const)),
  );
  const agora = dependencias.getAgora();
  return aprovacoes.map((aprovacao) => {
    const { empresaId, ...visivel } = aprovacao;
    const chamadoId = getChamadoId(aprovacao);
    const compra = findSituacao(aprovacao, compras.get(chamadoId));
    const maquina = dependencias.maquinas.find((item) => item.empresaId === empresaId && item.maquinaId === aprovacao.maquinaId);
    return {
      ...visivel,
      estado: aprovacao.estado === 'pendente' && isVencida(aprovacao, agora) ? 'expirada' : aprovacao.estado,
      chamadoId,
      maquinaNome: maquina?.nome ?? aprovacao.maquinaId,
      fornecedorNome: nomes.get(aprovacao.fornecedorId) ?? aprovacao.fornecedorId,
      compra,
      acao: getAcao(aprovacao, compra, agora),
      decisaoRepetivel: getDecisaoRepetivel(aprovacao, compra),
    };
  });
}

export async function requireAprovacao(aprovacaoId: string, conta: Conta, dependencias: Dependencias) {
  const todas = await listAprovacoes(conta, dependencias);
  const aprovacao = todas.find((item) => item.aprovacaoId === aprovacaoId);
  if (!aprovacao) throw new Recusa('nao_encontrado');
  return { aprovacao, isUltima: keepUltimas(todas).includes(aprovacao) };
}
