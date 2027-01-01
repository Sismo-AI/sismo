import type {
  EnvelopePagamentoX402,
  FacilitadorX402,
  RequisitoAceitoX402,
  ResultadoLiquidacaoX402,
  ResultadoVerificacaoX402,
} from './tipos-x402.ts';

export interface OpcoesFacilitadorHttp {
  readonly urlsFacilitadores: readonly string[];
  readonly timeoutMs?: number;
  readonly fetchFn?: typeof fetch;
}

const TIMEOUT_PADRAO_MS = 10_000;

const normalizarUrl = (url: string): string => url.replace(/\/+$/, '');

export function createFacilitadorHttp(opcoes: OpcoesFacilitadorHttp): FacilitadorX402 {
  const urls = opcoes.urlsFacilitadores.map(normalizarUrl).filter((url) => url.length > 0);
  const timeoutMs = opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS;
  const fetchFn = opcoes.fetchFn ?? fetch;

  async function postar(
    caminho: '/verify' | '/settle',
    corpo: Record<string, unknown>,
  ): Promise<
    | { readonly ok: true; readonly dados: Record<string, unknown> }
    | { readonly ok: false; readonly erro: 'pagamento_recusado' | 'facilitador_indisponivel'; readonly mensagem: string }
  > {
    if (urls.length === 0) {
      return { ok: false, erro: 'facilitador_indisponivel', mensagem: 'Nenhum facilitador x402 configurado.' };
    }

    for (const urlBase of urls) {
      let resposta: Response;
      try {
        resposta = await fetchFn(`${urlBase}${caminho}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(corpo),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        continue;
      }

      if (resposta.status >= 500) {
        continue;
      }

      let dados: Record<string, unknown> = {};
      try {
        const lido = await resposta.json();
        if (typeof lido === 'object' && lido !== null && !Array.isArray(lido)) {
          dados = lido as Record<string, unknown>;
        }
      } catch {
        dados = {};
      }

      if (resposta.status >= 400) {
        const motivo = typeof dados.invalidReason === 'string' ? dados.invalidReason : 'Pagamento recusado pelo facilitador.';
        return { ok: false, erro: 'pagamento_recusado', mensagem: motivo };
      }

      return { ok: true, dados };
    }

    return { ok: false, erro: 'facilitador_indisponivel', mensagem: 'Facilitadores x402 indisponíveis no momento.' };
  }

  return {
    async verify(envelopePagamento: EnvelopePagamentoX402, requisito: RequisitoAceitoX402): Promise<ResultadoVerificacaoX402> {
      const resultado = await postar('/verify', {
        x402Version: 2,
        paymentPayload: envelopePagamento,
        paymentRequirements: requisito,
      });
      if (!resultado.ok) {
        return { valido: false, erro: resultado.erro, mensagem: resultado.mensagem };
      }
      if (resultado.dados.isValid !== true) {
        const motivo =
          typeof resultado.dados.invalidReason === 'string' ? resultado.dados.invalidReason : 'Pagamento recusado pelo facilitador.';
        return { valido: false, erro: 'pagamento_recusado', mensagem: motivo };
      }
      return { valido: true };
    },
    async settle(envelopePagamento: EnvelopePagamentoX402, requisito: RequisitoAceitoX402): Promise<ResultadoLiquidacaoX402> {
      const resultado = await postar('/settle', {
        x402Version: 2,
        paymentPayload: envelopePagamento,
        paymentRequirements: requisito,
      });
      if (!resultado.ok) {
        return { liquidado: false, erro: resultado.erro, mensagem: resultado.mensagem };
      }
      if (resultado.dados.success !== true || typeof resultado.dados.transaction !== 'string') {
        const motivo =
          typeof resultado.dados.errorReason === 'string' ? resultado.dados.errorReason : 'Liquidação recusada pelo facilitador.';
        return { liquidado: false, erro: 'pagamento_recusado', mensagem: motivo };
      }
      return {
        liquidado: true,
        transacao: resultado.dados.transaction,
        pagador: typeof resultado.dados.payer === 'string' ? resultado.dados.payer : '',
      };
    },
  };
}
