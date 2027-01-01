export const REDE_BASE_SEPOLIA = 'eip155:84532';

export const ATIVO_USDC_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e';

export interface RequisitoAceitoX402 {
  readonly scheme: 'exact';
  readonly network: typeof REDE_BASE_SEPOLIA;
  readonly amount: string;
  readonly asset: typeof ATIVO_USDC_BASE_SEPOLIA;
  readonly payTo: string;
  readonly maxTimeoutSeconds: number;
  readonly extra: {
    readonly name: 'USDC';
    readonly version: '2';
  };
}

export interface RequisitoPagamentoX402 {
  readonly x402Version: 2;
  readonly error: string;
  readonly resource: {
    readonly url: string;
    readonly description: string;
    readonly mimeType: 'application/json';
  };
  readonly accepts: readonly RequisitoAceitoX402[];
  readonly extensions: {
    readonly 'payment-identifier': {
      readonly info: {
        readonly required: true;
      };
    };
  };
}

export interface EnvelopePagamentoX402 {
  readonly x402Version?: unknown;
  readonly accepted?: unknown;
  readonly payload?: unknown;
  readonly extensions?: Record<string, unknown>;
}

export type ResultadoVerificacaoX402 =
  | { readonly valido: true }
  | { readonly valido: false; readonly erro: 'pagamento_recusado' | 'facilitador_indisponivel'; readonly mensagem: string };

export type ResultadoLiquidacaoX402 =
  | { readonly liquidado: true; readonly transacao: string; readonly pagador: string }
  | { readonly liquidado: false; readonly erro: 'pagamento_recusado' | 'facilitador_indisponivel'; readonly mensagem: string };

export interface FacilitadorX402 {
  verify(envelopePagamento: EnvelopePagamentoX402, requisito: RequisitoAceitoX402): Promise<ResultadoVerificacaoX402>;
  settle(envelopePagamento: EnvelopePagamentoX402, requisito: RequisitoAceitoX402): Promise<ResultadoLiquidacaoX402>;
}

export type ModoFacilitadorX402 = 'http' | 'memoria';

export type ResultadoDecodificacaoEnvelope =
  | {
      readonly ok: true;
      readonly envelopePagamento: EnvelopePagamentoX402;
      readonly identificadorPagamento: string;
      readonly hashEnvelope: string;
    }
  | {
      readonly ok: false;
      readonly erro: 'pagamento_invalido' | 'identificador_pagamento_ausente';
      readonly mensagem: string;
    };
