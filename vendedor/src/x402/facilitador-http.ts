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

const normalizarUrl = (url: string): string => url.trim().replace(/\/+$/, '');

function readMotivoErro(dados: Record<string, unknown>, caminho: '/verify' | '/settle', padrao: string): string {
  if (caminho === '/settle' && typeof dados.errorReason === 'string') {
    return dados.errorReason;
  }
  if (typeof dados.invalidReason === 'string') {
    return dados.invalidReason;
  }
  if (typeof dados.errorReason === 'string') {
    return dados.errorReason;
  }
  return padrao;
}

export function createFacilitadorHttp(opcoes: OpcoesFacilitadorHttp): FacilitadorX402 {
  const urls = opcoes.urlsFacilitadores.map(normalizarUrl).filter((url) => url.length > 0);
  const timeoutMs = opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS;
  const fetchFn = opcoes.fetchFn ?? fetch;

  async function postar(
    caminho: '/verify' | '/settle',
    corpo: Record<string, unknown>,
  ): Promise<
    | { readonly ok: true; readonly dados: Record<string, unknown>; readonly houveFailover: boolean }
    | { readonly ok: false; readonly erro: 'pagamento_recusado' | 'facilitador_indisponivel'; readonly mensagem: string }
  > {
    if (urls.length === 0) {
      return { ok: false, erro: 'facilitador_indisponivel', mensagem: 'Nenhum facilitador x402 configurado.' };
    }

    let houveFailover = false;
    for (let indice = 0; indice < urls.length; indice += 1) {
      const urlBase = urls[indice];
      if (indice > 0) {
        houveFailover = true;
      }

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
        if (caminho === '/settle' && houveFailover) {
          return {
            ok: false,
            erro: 'facilitador_indisponivel',
            mensagem: 'Resultado da liquidação incerto após falha no facilitador primário.',
          };
        }
        return {
          ok: false,
          erro: 'pagamento_recusado',
          mensagem: readMotivoErro(dados, caminho, 'Pagamento recusado pelo facilitador.'),
        };
      }

      return { ok: true, dados, houveFailover };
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
        return {
          valido: false,
          erro: 'pagamento_recusado',
          mensagem: readMotivoErro(resultado.dados, '/verify', 'Pagamento recusado pelo facilitador.'),
        };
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
      const transacao = typeof resultado.dados.transaction === 'string' ? resultado.dados.transaction.trim() : '';
      if (resultado.dados.success !== true || transacao.length === 0) {
        if (resultado.houveFailover) {
          return {
            liquidado: false,
            erro: 'facilitador_indisponivel',
            mensagem: 'Resultado da liquidação incerto após falha no facilitador primário.',
          };
        }
        return {
          liquidado: false,
          erro: 'pagamento_recusado',
          mensagem: readMotivoErro(resultado.dados, '/settle', 'Liquidação recusada pelo facilitador.'),
        };
      }
      return {
        liquidado: true,
        transacao,
        pagador: typeof resultado.dados.payer === 'string' ? resultado.dados.payer : '',
      };
    },
  };
}
