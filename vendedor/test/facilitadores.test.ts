import assert from 'node:assert/strict';
import test from 'node:test';
import { createFacilitador } from '../src/x402/facilitador.ts';
import { createFacilitadorHttp } from '../src/x402/facilitador-http.ts';
import {
  ATIVO_USDC_BASE_SEPOLIA,
  REDE_BASE_SEPOLIA,
  type EnvelopePagamentoX402,
  type RequisitoAceitoX402,
} from '../src/x402/tipos-x402.ts';

const REQUISITO_TESTE: RequisitoAceitoX402 = {
  scheme: 'exact',
  network: REDE_BASE_SEPOLIA,
  amount: '280000',
  asset: ATIVO_USDC_BASE_SEPOLIA,
  payTo: '0x2222222222222222222222222222222222222222',
  maxTimeoutSeconds: 300,
  extra: { name: 'USDC', version: '2' },
};

const ENVELOPE_TESTE: EnvelopePagamentoX402 = {
  x402Version: 2,
  accepted: REQUISITO_TESTE,
  payload: { nonce: 'nonce-http-01' },
  extensions: {
    'payment-identifier': {
      info: { id: 'id-http-facilitador-0001-xyz' },
    },
  },
};

test('facilitador http faz failover do primario (503) para o secundario (200) em verify e settle', async () => {
  const chamadas: string[] = [];
  const fetchMock: typeof fetch = async (entrada) => {
    const url = String(entrada);
    chamadas.push(url);
    if (new URL(url).hostname === 'primario.exemplo') {
      return new Response(JSON.stringify({ erro: 'indisponivel' }), { status: 503 });
    }
    if (url.endsWith('/verify')) {
      return new Response(JSON.stringify({ isValid: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, transaction: '0xabc', payer: '0xdef' }), { status: 200 });
  };

  const facilitador = createFacilitadorHttp({
    urlsFacilitadores: ['https://primario.exemplo/', 'https://secundario.exemplo'],
    fetchFn: fetchMock,
  });

  const verificacao = await facilitador.verify(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(verificacao.valido, true);

  const liquidacao = await facilitador.settle(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(liquidacao.liquidado, true);
  if (liquidacao.liquidado) {
    assert.equal(liquidacao.transacao, '0xabc');
    assert.equal(liquidacao.pagador, '0xdef');
  }

  assert.deepEqual(chamadas, [
    'https://primario.exemplo/verify',
    'https://secundario.exemplo/verify',
    'https://primario.exemplo/settle',
    'https://secundario.exemplo/settle',
  ]);
});

test('facilitador http nao faz failover quando o primario recusa o pagamento (400 ou isValid false)', async () => {
  const chamadas: string[] = [];
  const fetchMock: typeof fetch = async (entrada) => {
    const url = String(entrada);
    chamadas.push(url);
    return new Response(JSON.stringify({ isValid: false, invalidReason: 'valor_invalido' }), { status: 200 });
  };

  const facilitador = createFacilitadorHttp({
    urlsFacilitadores: ['https://primario.exemplo', 'https://secundario.exemplo'],
    fetchFn: fetchMock,
  });

  const verificacao = await facilitador.verify(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(verificacao.valido, false);
  if (!verificacao.valido) {
    assert.equal(verificacao.erro, 'pagamento_recusado');
    assert.equal(verificacao.mensagem, 'valor_invalido');
  }
  assert.deepEqual(chamadas, ['https://primario.exemplo/verify']);
});

test('facilitador http devolve facilitador_indisponivel quando todos falham', async () => {
  const fetchMock: typeof fetch = async () => {
    throw new Error('falha de rede');
  };

  const facilitador = createFacilitador({
    modo: 'http',
    urlPrimario: 'https://primario.exemplo',
    fetchFn: fetchMock,
  });

  const verificacao = await facilitador.verify(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(verificacao.valido, false);
  if (!verificacao.valido) {
    assert.equal(verificacao.erro, 'facilitador_indisponivel');
  }
});

test('createFacilitador no modo memoria aprova envelope valido e recusa versao invalida', async () => {
  const facilitador = createFacilitador({ modo: 'memoria' });
  const ok = await facilitador.verify(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(ok.valido, true);

  const invalido = await facilitador.verify({ ...ENVELOPE_TESTE, x402Version: 1 }, REQUISITO_TESTE);
  assert.equal(invalido.valido, false);

  const semAccepted = await facilitador.verify({ ...ENVELOPE_TESTE, accepted: undefined }, REQUISITO_TESTE);
  assert.equal(semAccepted.valido, false);
});

test('facilitador http le errorReason em 400 do settle, rejeita transaction vazia e faz trim nas URLs', async () => {
  const urlsChamadas: string[] = [];
  const fetchErro400: typeof fetch = async (entrada) => {
    urlsChamadas.push(String(entrada));
    return new Response(JSON.stringify({ errorReason: 'insufficient_funds' }), { status: 400 });
  };
  const facilitador = createFacilitador({
    modo: 'http',
    urlPrimario: ' https://primario.exemplo/ ',
    fetchFn: fetchErro400,
  });
  const recusado = await facilitador.settle(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(recusado.liquidado, false);
  if (!recusado.liquidado) {
    assert.equal(recusado.erro, 'pagamento_recusado');
    assert.equal(recusado.mensagem, 'insufficient_funds');
  }
  assert.deepEqual(urlsChamadas, ['https://primario.exemplo/settle']);

  const fetchTxVazia: typeof fetch = async () => new Response(JSON.stringify({ success: true, transaction: '   ' }), { status: 200 });
  const facilitadorTxVazia = createFacilitadorHttp({ urlsFacilitadores: ['https://primario.exemplo'], fetchFn: fetchTxVazia });
  const txVazia = await facilitadorTxVazia.settle(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(txVazia.liquidado, false);
  if (!txVazia.liquidado) {
    assert.equal(txVazia.erro, 'pagamento_recusado');
  }
});

test('facilitador http trata recusa do secundario apos failover no settle como facilitador_indisponivel', async () => {
  const fetchMock: typeof fetch = async (entrada) => {
    const url = String(entrada);
    if (new URL(url).hostname === 'primario.exemplo') {
      return new Response(JSON.stringify({ erro: 'timeout' }), { status: 503 });
    }
    return new Response(JSON.stringify({ success: false, errorReason: 'nonce_used' }), { status: 400 });
  };

  const facilitador = createFacilitadorHttp({
    urlsFacilitadores: ['https://primario.exemplo', 'https://secundario.exemplo'],
    fetchFn: fetchMock,
  });

  const liquidacao = await facilitador.settle(ENVELOPE_TESTE, REQUISITO_TESTE);
  assert.equal(liquidacao.liquidado, false);
  if (!liquidacao.liquidado) {
    assert.equal(liquidacao.erro, 'facilitador_indisponivel');
  }
});
