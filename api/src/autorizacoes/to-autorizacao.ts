import type { Autorizacao, Fornecedor, Saldo } from '../tipos.ts';
import { isCentavos, isInstante, isObjeto, isTexto } from '../validar.ts';

const ESTADOS: Autorizacao['estado'][] = ['ativa', 'revogada', 'expirada'];

const isFornecedor = (valor: unknown): valor is Fornecedor => isObjeto(valor) && isTexto(valor.fornecedorId) && isTexto(valor.nome);

function toFornecedores(valor: unknown): Fornecedor[] | null {
  if (!Array.isArray(valor) || !valor.every(isFornecedor)) return null;
  return valor.map(({ fornecedorId, nome }) => ({ fornecedorId, nome }));
}

export function toAutorizacao(resposta: unknown): Autorizacao | null {
  if (!isObjeto(resposta)) return null;
  const { autorizacaoId, empresaId, maquinaId, limitePorCompraCentavos, orcamentoTotalCentavos, validaAte } = resposta;
  const estado = ESTADOS.find((item) => item === resposta.estado);
  const fornecedores = toFornecedores(resposta.fornecedores);
  if (!estado || !fornecedores?.length || !isTexto(autorizacaoId) || !isTexto(empresaId) || !isTexto(maquinaId)) return null;
  if (!isCentavos(limitePorCompraCentavos) || !isCentavos(orcamentoTotalCentavos) || !isInstante(validaAte)) return null;
  return { autorizacaoId, empresaId, maquinaId, limitePorCompraCentavos, orcamentoTotalCentavos, fornecedores, validaAte, estado };
}

export function toAutorizacaoDaMaquina(resposta: unknown): { autorizacao: Autorizacao | null } | null {
  if (!isObjeto(resposta)) return null;
  if (resposta.autorizacao === null) return { autorizacao: null };
  const autorizacao = toAutorizacao(resposta.autorizacao);
  return autorizacao && autorizacao.estado !== 'revogada' ? { autorizacao } : null;
}

export function toSaldo(resposta: unknown): Saldo | null {
  if (!isObjeto(resposta)) return null;
  const { empresaId, autorizacaoId, gastoCentavos, reservadoCentavos } = resposta;
  if (!isTexto(empresaId) || !isTexto(autorizacaoId) || !isCentavos(gastoCentavos, 0) || !isCentavos(reservadoCentavos, 0)) return null;
  return { empresaId, autorizacaoId, gastoCentavos, reservadoCentavos };
}

export const toListaFornecedores = (resposta: unknown): Fornecedor[] | null =>
  isObjeto(resposta) ? toFornecedores(resposta.fornecedores) : null;
