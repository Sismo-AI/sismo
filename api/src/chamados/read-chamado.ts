import { getAcao, isVencida } from '../aprovacoes/get-acao.ts';
import { findSituacao, getChamadoId, keepUltimas, listAprovacoes, readNomes } from '../aprovacoes/read-aprovacoes.ts';
import { callServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Aprovacao, Conta, Dependencias, EventoChamado, Parte } from '../tipos.ts';
import { getSituacaoChamado, isResolvido, type SituacaoChamado } from './get-situacao-chamado.ts';
import { listResumos, readEventos } from './read-eventos.ts';
import { toComprasDetalhadas, type CompraDetalhada } from './to-compra.ts';

export type ChamadoDaLista = { chamadoId: string; maquinaNome: string; abertoEm: string; resolvidoEm: string | null };

export type CompraDaTela = Omit<CompraDetalhada, 'chaveCompra' | 'fornecedorId'> & {
  fornecedorNome: string;
  aprovacao: Aprovacao['estado'] | null;
};

export type EtapaDaTela = Omit<EventoChamado, 'chamadoId' | 'empresaId' | 'maquinaId' | 'fornecedorId'> & { fornecedorNome?: string };

export type Chamado = ChamadoDaLista & {
  situacao: Parte<SituacaoChamado>;
  etapas: EtapaDaTela[];
  compras: Parte<CompraDaTela[]>;
};

const getMaquinaNome = (empresaId: string, maquinaId: string, { maquinas }: Dependencias): string =>
  maquinas.find((item) => item.empresaId === empresaId && item.maquinaId === maquinaId)?.nome ?? maquinaId;

export async function readChamados(conta: Conta, dependencias: Dependencias): Promise<ChamadoDaLista[]> {
  const eventos = await readEventos({ empresaId: conta.empresaId }, dependencias);
  return listResumos(eventos).map(({ chamadoId, empresaId, maquinaId, abertoEm, resolvidoEm }) => ({
    chamadoId,
    maquinaNome: getMaquinaNome(empresaId, maquinaId, dependencias),
    abertoEm,
    resolvidoEm,
  }));
}

const readCompras = (empresaId: string, chamadoId: string, dependencias: Dependencias): Promise<Parte<CompraDetalhada[]>> =>
  callServico(
    {
      servico: 'pagamentos',
      operacao: 'compras_do_chamado',
      chamar: () => dependencias.pagamentos.listCompras({ empresaId, chamadoId }),
      toDados: (resposta) => toComprasDetalhadas(resposta, chamadoId),
    },
    dependencias,
  );

async function readAprovacoes(conta: Conta, chamadoId: string, dependencias: Dependencias): Promise<Parte<Aprovacao[]>> {
  try {
    const todas = await listAprovacoes(conta, dependencias);
    return { estado: 'disponivel', dados: keepUltimas(todas).filter((aprovacao) => getChamadoId(aprovacao) === chamadoId) };
  } catch (erro) {
    if (erro instanceof Recusa) return { estado: 'indisponivel' };
    throw erro;
  }
}

function getSituacao(
  eventos: EventoChamado[],
  compras: Parte<CompraDetalhada[]>,
  aprovacoes: Parte<Aprovacao[]>,
  agora: Date,
): Parte<SituacaoChamado> {
  if (isResolvido(eventos)) return { estado: 'disponivel', dados: 'resolvido' };
  if (compras.estado !== 'disponivel' || aprovacoes.estado !== 'disponivel') return { estado: 'indisponivel' };
  const isPagaOuConferindo = (chave: string) =>
    compras.dados.some(({ chaveCompra, estado }) => chaveCompra === chave && (estado === 'confirmada' || estado === 'pendente'));
  const comAcao = aprovacoes.dados
    .filter(({ chaveCompra }) => !isPagaOuConferindo(chaveCompra))
    .map((aprovacao) => ({ ...aprovacao, acao: getAcao(aprovacao, findSituacao(aprovacao, compras), agora) }));
  return { estado: 'disponivel', dados: getSituacaoChamado({ eventos, compras: compras.dados, aprovacoes: comAcao }) };
}

function toEtapa(evento: EventoChamado, nomes: Map<string, string>): EtapaDaTela {
  const { eventoId, instante, etapa, descricao, estado, fornecedorId, valorCentavos, trechoManual, contaDecisao } = evento;
  return {
    eventoId,
    instante,
    etapa,
    descricao,
    ...(estado ? { estado } : {}),
    ...(fornecedorId ? { fornecedorNome: nomes.get(fornecedorId) ?? fornecedorId } : {}),
    ...(valorCentavos ? { valorCentavos } : {}),
    ...(trechoManual ? { trechoManual } : {}),
    ...(contaDecisao ? { contaDecisao } : {}),
  };
}

export async function readChamado(chamadoId: string, conta: Conta, dependencias: Dependencias): Promise<Chamado> {
  const eventos = await readEventos({ empresaId: conta.empresaId, chamadoId }, dependencias);
  const [resumo] = listResumos(eventos);
  if (!resumo) throw new Recusa('nao_encontrado');
  const [compras, aprovacoes, nomes] = await Promise.all([
    readCompras(conta.empresaId, chamadoId, dependencias),
    readAprovacoes(conta, chamadoId, dependencias),
    readNomes(conta, dependencias),
  ]);
  const agora = dependencias.getAgora();
  const findAprovacao = (chave: string): Aprovacao['estado'] | null => {
    const aprovacao = aprovacoes.estado === 'disponivel' ? aprovacoes.dados.find(({ chaveCompra }) => chaveCompra === chave) : undefined;
    if (!aprovacao) return null;
    return aprovacao.estado === 'pendente' && isVencida(aprovacao, agora) ? 'expirada' : aprovacao.estado;
  };
  return {
    chamadoId,
    maquinaNome: getMaquinaNome(resumo.empresaId, resumo.maquinaId, dependencias),
    abertoEm: resumo.abertoEm,
    resolvidoEm: resumo.resolvidoEm,
    situacao: getSituacao(eventos, compras, aprovacoes, agora),
    etapas: eventos.map((evento) => toEtapa(evento, nomes)),
    compras:
      compras.estado === 'disponivel'
        ? {
            estado: 'disponivel',
            dados: compras.dados.map(({ chaveCompra, fornecedorId, ...compra }) => ({
              ...compra,
              fornecedorNome: nomes.get(fornecedorId) ?? fornecedorId,
              aprovacao: findAprovacao(chaveCompra),
            })),
          }
        : compras,
  };
}
