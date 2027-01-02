import assert from 'node:assert/strict';
import test from 'node:test';
import { createHandlerVendedor } from '../src/handler.ts';
import type { ConfigVendedor } from '../src/config.ts';
import { encodeCabecalhoBase64 } from '../src/x402/build-requisitos.ts';
import { createFacilitadorMemoria } from '../src/x402/facilitador-memoria.ts';
import { createValidadorContrato } from './load-esquemas.ts';

const validarContrato = createValidadorContrato();

const CONFIG_BASE: ConfigVendedor = {
  demonstracaoAtiva: true,
  porta: 3001,
  perfilLaudo: 'falha_5_dias',
  facilitadorModo: 'memoria',
  enderecosRecebedores: {
    'forn-manutencao': '0x1111111111111111111111111111111111111111',
    'forn-rolamentos': '0x2222222222222222222222222222222222222222',
  },
};

function createEventoHttpV2(
  metodo: string,
  caminho: string,
  opcoes: { query?: string; headers?: Record<string, string>; corpo?: string } = {},
) {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: caminho,
    rawQueryString: opcoes.query ?? '',
    headers: {
      host: 'vendedor.example',
      ...opcoes.headers,
    },
    requestContext: {
      accountId: '000000000000',
      apiId: 'api-vendedor',
      domainName: 'vendedor.example',
      domainPrefix: 'vendedor',
      http: {
        method: metodo,
        path: caminho,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'node-test',
      },
      requestId: 'req-1',
      routeKey: '$default',
      stage: '$default',
      time: '30/Dec/2026:12:00:00 +0000',
      timeEpoch: 1798632000000,
    },
    body: opcoes.corpo,
    isBase64Encoded: false,
  };
}

function buildEnvelopePagamento(identificadorPagamento: string, amount: string, payTo: string) {
  return encodeCabecalhoBase64({
    x402Version: 2,
    accepted: {
      scheme: 'exact',
      network: 'eip155:84532',
      amount,
      asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      payTo,
      maxTimeoutSeconds: 300,
      extra: {
        name: 'USDC',
        version: '2',
      },
    },
    payload: {
      signature: '0xassinatura-de-teste',
    },
    extensions: {
      'payment-identifier': {
        info: {
          id: identificadorPagamento,
        },
      },
    },
  });
}

test('handler Lambda bloqueia troca direta de cenário quando demonstração está desativada', async () => {
  const handlerLambda = createHandlerVendedor({
    config: { ...CONFIG_BASE, demonstracaoAtiva: false },
    facilitador: createFacilitadorMemoria(),
  });

  const resposta = (await handlerLambda({ cenario: 'compra_bloqueada' })) as Record<string, unknown>;
  assert.equal(resposta.ok, false);
  assert.equal(resposta.erro, 'demonstracao_desativada');
});

test('handler Lambda valida saúde e jornada completa nos três cenários com contratos JSON Schema', async () => {
  const handlerLambda = createHandlerVendedor({
    config: CONFIG_BASE,
    facilitador: createFacilitadorMemoria(),
    obterAgora: () => new Date('2026-12-30T12:00:00Z'),
  });

  const saude = (await handlerLambda(createEventoHttpV2('GET', '/saude'))) as { statusCode: number; body: string };
  assert.equal(saude.statusCode, 200);
  assert.deepEqual(JSON.parse(saude.body), { estado: 'ok' });

  const trocaBloqueada = await handlerLambda({ cenario: 'compra_bloqueada' });
  assert.equal(validarContrato('cenario-demonstracao', trocaBloqueada), true);
  assert.deepEqual(trocaBloqueada, { cenario: 'compra_bloqueada' });

  const ofertasBloqueadas = (await handlerLambda(createEventoHttpV2('GET', '/ofertas', { query: 'tipo=peca&codigoPeca=ROL-6205' }))) as {
    statusCode: number;
    body: string;
  };
  assert.equal(ofertasBloqueadas.statusCode, 200);
  const listaBloqueada = JSON.parse(ofertasBloqueadas.body) as { ofertas: Array<{ ofertaId: string }> };
  assert.equal(validarContrato('lista-ofertas', listaBloqueada), true);
  assert.equal(listaBloqueada.ofertas.length, 1);
  assert.equal(listaBloqueada.ofertas[0]?.ofertaId, 'ofe-peca-99');
  assert.equal(validarContrato('oferta', listaBloqueada.ofertas[0]), true);

  const trocaConcluido = await handlerLambda({ cenario: 'reparo_concluido' });
  assert.equal(validarContrato('cenario-demonstracao', trocaConcluido), true);

  const diag402 = (await handlerLambda(createEventoHttpV2('POST', '/ofertas/ofe-diag-01/comprar'))) as {
    statusCode: number;
    headers: Record<string, string>;
  };
  assert.equal(diag402.statusCode, 402);
  assert.ok(diag402.headers['payment-required']);

  const diag200 = (await handlerLambda(
    createEventoHttpV2('POST', '/ofertas/ofe-diag-01/comprar', {
      headers: {
        'payment-signature': buildEnvelopePagamento(
          'id-diag-0123456789abcdef',
          '15000',
          CONFIG_BASE.enderecosRecebedores['forn-manutencao'],
        ),
      },
    }),
  )) as { statusCode: number; body: string; headers: Record<string, string> };
  assert.equal(diag200.statusCode, 200);
  assert.ok(diag200.headers['payment-response']);
  assert.equal(validarContrato('entrega', JSON.parse(diag200.body)), true);

  const trocaPerdida = await handlerLambda({ cenario: 'confirmacao_perdida' });
  assert.equal(validarContrato('cenario-demonstracao', trocaPerdida), true);

  const assinaturaPeca = buildEnvelopePagamento('id-peca-0123456789abcdef', '280000', CONFIG_BASE.enderecosRecebedores['forn-rolamentos']);
  const peca504 = (await handlerLambda(
    createEventoHttpV2('POST', '/ofertas/ofe-peca-01/comprar', {
      headers: { 'payment-signature': assinaturaPeca },
    }),
  )) as { statusCode: number };
  assert.equal(peca504.statusCode, 504);

  const peca200 = (await handlerLambda(
    createEventoHttpV2('POST', '/ofertas/ofe-peca-01/comprar', {
      headers: { 'payment-signature': assinaturaPeca },
    }),
  )) as { statusCode: number; body: string; headers: Record<string, string> };
  assert.equal(peca200.statusCode, 200);
  assert.ok(peca200.headers['payment-response']);
  assert.equal(validarContrato('entrega', JSON.parse(peca200.body)), true);
});
