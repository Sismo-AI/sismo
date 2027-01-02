import { toCompra } from '../aprovacoes/to-aprovacao.ts';
import type { CompraDoChamado } from '../tipos.ts';
import { isCentavos, isInstante, isObjeto, isTexto } from '../validar.ts';

const TIPOS = ['diagnostico', 'peca', 'tecnico'] as const;
const TRANSACAO = /^0x[0-9a-fA-F]{64}$/;

export type TipoCompra = (typeof TIPOS)[number];

export type Diagnostico = { causaProvavel: string; confianca: number; diasAteFalha: number; precisaPeca: boolean; codigoPeca?: string };

export type Entrega = {
  comprovanteId: string;
  entregueEm: string;
  previsaoEntregaEm?: string;
  agendadoPara?: string;
  diagnostico?: Diagnostico;
};

export type CompraDetalhada = CompraDoChamado & {
  chaveCompra: string;
  tipo: TipoCompra;
  fornecedorId: string;
  descricao: string;
  motivo: string;
  valorCentavos: number;
  txHash?: string;
  entrega?: Entrega;
};

function toDiagnostico(valor: unknown): Diagnostico | undefined {
  if (!isObjeto(valor)) return undefined;
  const { causaProvavel, confianca, diasAteFalha, precisaPeca, codigoPeca } = valor;
  if (!isTexto(causaProvavel) || typeof confianca !== 'number' || confianca < 0 || confianca > 1) return undefined;
  if (typeof diasAteFalha !== 'number' || !Number.isInteger(diasAteFalha) || diasAteFalha < 0) return undefined;
  if (typeof precisaPeca !== 'boolean') return undefined;
  return { causaProvavel, confianca, diasAteFalha, precisaPeca, ...(isTexto(codigoPeca) ? { codigoPeca } : {}) };
}

function toEntrega(valor: unknown): Entrega | undefined {
  if (!isObjeto(valor) || !isTexto(valor.comprovanteId) || !isInstante(valor.entregueEm)) return undefined;
  const { comprovanteId, entregueEm, previsaoEntregaEm, agendadoPara } = valor;
  const diagnostico = toDiagnostico(valor.diagnostico);
  return {
    comprovanteId,
    entregueEm,
    ...(isInstante(previsaoEntregaEm) ? { previsaoEntregaEm } : {}),
    ...(isInstante(agendadoPara) ? { agendadoPara } : {}),
    ...(diagnostico ? { diagnostico } : {}),
  };
}

function toCompraDetalhada(valor: unknown, chamadoId: string): CompraDetalhada | null {
  if (!isObjeto(valor) || !isObjeto(valor.resultado)) return null;
  const { fornecedorId, descricao, resultado } = valor;
  const { motivo, valorCentavos, txHash } = resultado;
  const compra = toCompra(resultado);
  const tipo = TIPOS.find((item) => compra?.chaveCompra === `${chamadoId}:${item}`);
  if (!compra?.chaveCompra || !tipo) return null;
  if (!isTexto(fornecedorId) || !isTexto(descricao) || !isTexto(motivo) || !isCentavos(valorCentavos)) return null;
  const entrega = toEntrega(resultado.entrega);
  const isPaga = compra.estado === 'confirmada';
  if (isPaga && (!entrega || !isTexto(txHash) || !TRANSACAO.test(txHash))) return null;
  const { chaveCompra, estado, atualizadoEm } = compra;
  return {
    chaveCompra,
    estado,
    atualizadoEm,
    tipo,
    fornecedorId,
    descricao,
    motivo,
    valorCentavos,
    ...(isPaga && isTexto(txHash) ? { txHash } : {}),
    ...(isPaga && entrega ? { entrega } : {}),
  };
}

export function toComprasDetalhadas(resposta: unknown, chamadoId: string): CompraDetalhada[] | null {
  if (!isObjeto(resposta) || !Array.isArray(resposta.compras)) return null;
  const compras = resposta.compras.map((compra) => toCompraDetalhada(compra, chamadoId));
  if (!compras.every((compra) => compra !== null)) return null;
  if (new Set(compras.map(({ tipo }) => tipo)).size < compras.length) return null;
  return compras.toSorted((a, b) => TIPOS.indexOf(a.tipo) - TIPOS.indexOf(b.tipo));
}
