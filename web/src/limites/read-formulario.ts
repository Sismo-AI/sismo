import { toCentavos, toDataDoCampo, toFimDoDia } from '../formatar.ts';
import type { PedidoLimites } from '../tipos.ts';

const MAXIMO_CENTAVOS = 100_000_000;

export function readFormulario(formulario: FormData, maquinaId: string, agora: Date): PedidoLimites | { mensagem: string } {
  const limitePorCompraCentavos = toCentavos(String(formulario.get('limite')));
  const orcamentoTotalCentavos = toCentavos(String(formulario.get('orcamento')));
  const validade = String(formulario.get('validade'));
  const fornecedores = formulario.getAll('fornecedor').map(String);
  if (!limitePorCompraCentavos || !orcamentoTotalCentavos) return { mensagem: 'Escreva os valores em reais, como 5.000,00.' };
  if (orcamentoTotalCentavos > MAXIMO_CENTAVOS) return { mensagem: 'O orçamento pode ter no máximo R$ 1.000.000,00.' };
  if (limitePorCompraCentavos > orcamentoTotalCentavos) return { mensagem: 'O limite por compra não pode ser maior que o orçamento.' };
  if (fornecedores.length === 0) return { mensagem: 'Escolha pelo menos um fornecedor.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validade)) return { mensagem: 'Escolha até quando os limites valem.' };
  if (validade < toDataDoCampo(agora)) return { mensagem: 'A validade precisa ser uma data futura.' };
  return { maquinaId, limitePorCompraCentavos, orcamentoTotalCentavos, fornecedores, validaAte: toFimDoDia(validade) };
}
