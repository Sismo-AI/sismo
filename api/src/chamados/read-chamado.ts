import { getAcao, isVencida } from '../aprovacoes/get-acao.ts';
import { findSituacao, getChamadoId, keepUltimas, readComprasComo, readListaAprovacoes, readNomes } from '../aprovacoes/read-aprovacoes.ts';
import { requireDados } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Aprovacao, Conta, Dependencias, EventoChamado, Parte } from '../tipos.ts';
import { getSituacaoChamado, isResolvido, type SituacaoChamado } from './get-situacao-chamado.ts';
import { listResumos, readEventos } from './read-eventos.ts';
import { toComprasDetalhadas, type CompraDetalhada } from './to-compra.ts';

export type ChamadoDaLista = { chamadoId: string; maquinaNome: string; abertoEm: string; resolvidoEm: string | null };

export type EstadoAprovacaoDaTela = Aprovacao['estado'] | 'reaberta' | 'indisponivel';

export type CompraDaTela = Omit<CompraDetalhada, 'chaveCompra' | 'fornecedorId'> & {
  fornecedorNome: string;
  aprovacao: EstadoAprovacaoDaTela | null;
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
  const eventos = requireDados(await readEventos({ empresaId: conta.empresaId }, dependencias));
  return listResumos(eventos).map(({ chamadoId, empresaId, maquinaId, abertoEm, resolvidoEm }) => ({
    chamadoId,
    maquinaNome: getMaquinaNome(empresaId, maquinaId, dependencias),
    abertoEm,
    resolvidoEm,
  }));
}

async function readAprovacoes(conta: Conta, chamadoId: string, dependencias: Dependencias): Promise<Parte<Aprovacao[]>> {
  const todas = await readListaAprovacoes(conta, dependencias);
  if (todas.estado !== 'disponivel') return todas;
  return { estado: 'disponivel', dados: keepUltimas(todas.dados).filter((aprovacao) => getChamadoId(aprovacao) === chamadoId) };
}

function findEstadoAprovacao(chave: string, aprovacoes: Parte<Aprovacao[]>, agora: Date): EstadoAprovacaoDaTela | null {
  if (aprovacoes.estado !== 'disponivel') return 'indisponivel';
  const aprovacao = aprovacoes.dados.find(({ chaveCompra }) => chaveCompra === chave);
  if (!aprovacao) return null;
  if (aprovacao.reabertaEm) return 'reaberta';
  return aprovacao.estado === 'pendente' && isVencida(aprovacao, agora) ? 'expirada' : aprovacao.estado;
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
  const eventos = requireDados(await readEventos({ empresaId: conta.empresaId, chamadoId }, dependencias));
  const [resumo] = listResumos(eventos);
  if (!resumo) throw new Recusa('nao_encontrado');
  const [compras, aprovacoes, nomes] = await Promise.all([
    readComprasComo({ empresaId: conta.empresaId, chamadoId }, (resposta) => toComprasDetalhadas(resposta, chamadoId), dependencias),
    readAprovacoes(conta, chamadoId, dependencias),
    readNomes(conta, dependencias),
  ]);
  const agora = dependencias.getAgora();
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
              aprovacao: findEstadoAprovacao(chaveCompra, aprovacoes, agora),
            })),
          }
        : compras,
  };
}
