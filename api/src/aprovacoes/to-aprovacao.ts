import type { Aprovacao, CompraDoChamado, EstadoCompra } from '../tipos.ts';
import { isCentavos, isInstante, isObjeto, isTexto } from '../validar.ts';

const ESTADOS: Aprovacao['estado'][] = ['pendente', 'aprovada', 'recusada', 'expirada', 'usada'];
const MOTIVOS: Aprovacao['motivo'][] = ['acima_do_limite_por_compra', 'orcamento_excedido'];
const ESTADOS_COMPRA: EstadoCompra[] = ['confirmada', 'pendente', 'recusada', 'aguardando_aprovacao'];
const CHAVE = /^cha-[a-z0-9-]{1,60}:(diagnostico|peca|tecnico)$/;

export function toAprovacao(resposta: unknown): Aprovacao | null {
  if (!isObjeto(resposta)) return null;
  const { aprovacaoId, empresaId, maquinaId, chaveCompra, fornecedorId, descricao, valorCentavos, criadaEm, expiraEm } = resposta;
  const { motivoRecusa, reabertaEm } = resposta;
  const estado = ESTADOS.find((item) => item === resposta.estado);
  const motivo = MOTIVOS.find((item) => item === resposta.motivo);
  if (!estado || !motivo || !isTexto(aprovacaoId) || !isTexto(empresaId) || !isTexto(maquinaId) || !isTexto(fornecedorId)) return null;
  if (!isTexto(chaveCompra) || !CHAVE.test(chaveCompra) || !isTexto(descricao) || !isCentavos(valorCentavos)) return null;
  if (!isInstante(criadaEm) || !isInstante(expiraEm)) return null;
  return {
    aprovacaoId,
    empresaId,
    maquinaId,
    chaveCompra,
    fornecedorId,
    descricao,
    valorCentavos,
    motivo,
    criadaEm,
    expiraEm,
    estado,
    ...(isTexto(motivoRecusa) ? { motivoRecusa } : {}),
    ...(isInstante(reabertaEm) ? { reabertaEm } : {}),
  };
}

export function toListaAprovacoes(resposta: unknown): Aprovacao[] | null {
  if (!isObjeto(resposta) || !Array.isArray(resposta.aprovacoes)) return null;
  const aprovacoes = resposta.aprovacoes.map(toAprovacao);
  return aprovacoes.every((aprovacao) => aprovacao !== null) ? aprovacoes : null;
}

export function toCompra(resposta: unknown): CompraDoChamado | null {
  if (!isObjeto(resposta)) return null;
  const { chaveCompra, atualizadoEm } = resposta;
  const estado = ESTADOS_COMPRA.find((item) => item === resposta.estado);
  if (!estado || !isInstante(atualizadoEm)) return null;
  if (chaveCompra === undefined && estado === 'recusada') return { chaveCompra: null, estado, atualizadoEm };
  return isTexto(chaveCompra) ? { chaveCompra, estado, atualizadoEm } : null;
}

export function toListaCompras(resposta: unknown): CompraDoChamado[] | null {
  if (!isObjeto(resposta) || !Array.isArray(resposta.compras)) return null;
  const compras = resposta.compras.map((compra: unknown) => (isObjeto(compra) ? toCompra(compra.resultado) : null));
  return compras.every((compra) => compra !== null) ? compras : null;
}
