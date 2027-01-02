import { createHash } from 'node:crypto';
import type {
  EnvelopePagamentoX402,
  FacilitadorX402,
  RequisitoAceitoX402,
  ResultadoLiquidacaoX402,
  ResultadoVerificacaoX402,
} from './tipos-x402.ts';

export interface OpcoesFacilitadorMemoria {
  readonly recusar?: boolean;
  readonly motivoRecusa?: string;
  readonly pagadorPadrao?: string;
}

export function createFacilitadorMemoria(opcoes: OpcoesFacilitadorMemoria = {}): FacilitadorX402 {
  const recusar = opcoes.recusar ?? false;
  const motivoRecusa = opcoes.motivoRecusa ?? 'Pagamento recusado pelo facilitador.';
  const pagadorPadrao = opcoes.pagadorPadrao ?? '0x3333333333333333333333333333333333333333';

  return {
    async verify(envelopePagamento: EnvelopePagamentoX402, requisito: RequisitoAceitoX402): Promise<ResultadoVerificacaoX402> {
      if (recusar) {
        return { valido: false, erro: 'pagamento_recusado', mensagem: motivoRecusa };
      }
      if (envelopePagamento.x402Version !== 2) {
        return { valido: false, erro: 'pagamento_recusado', mensagem: 'Versão x402 incompatível.' };
      }
      const aceito = envelopePagamento.accepted;
      if (typeof aceito !== 'object' || aceito === null || Array.isArray(aceito)) {
        return { valido: false, erro: 'pagamento_recusado', mensagem: 'Requisitos aceitos ausentes ou inválidos.' };
      }
      const registro = aceito as Record<string, unknown>;
      if (registro.amount !== requisito.amount || registro.network !== requisito.network || registro.asset !== requisito.asset) {
        return { valido: false, erro: 'pagamento_recusado', mensagem: 'Requisitos do pagamento divergem da oferta.' };
      }
      if (registro.payTo !== requisito.payTo) {
        return { valido: false, erro: 'pagamento_recusado', mensagem: 'Destinatário do pagamento diverge do fornecedor.' };
      }
      return { valido: true };
    },
    async settle(envelopePagamento: EnvelopePagamentoX402, requisito: RequisitoAceitoX402): Promise<ResultadoLiquidacaoX402> {
      if (recusar) {
        return { liquidado: false, erro: 'pagamento_recusado', mensagem: motivoRecusa };
      }
      const resumo = createHash('sha256').update(JSON.stringify({ envelopePagamento, requisito }), 'utf8').digest('hex');
      return {
        liquidado: true,
        transacao: `0x${resumo}`,
        pagador: pagadorPadrao,
      };
    },
  };
}
