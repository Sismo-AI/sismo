import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.ts';
import { findOfertaPorId } from '../src/catalogo.ts';
import { createRepositorioCenarioEmMemoria } from '../src/simulacao.ts';
import type { EntregaDiagnostico, EntregaPeca, EntregaTecnico } from '../src/tipos.ts';
import { encodeCabecalhoBase64, ENDERECOS_RECEBEDORES_PADRAO, resolveEnderecoRecebedor } from '../src/x402/build-requisitos.ts';
import { createFacilitadorMemoria } from '../src/x402/facilitador-memoria.ts';
import {
  ATIVO_USDC_BASE_SEPOLIA,
  REDE_BASE_SEPOLIA,
  type EnvelopePagamentoX402,
  type FacilitadorX402,
  type RequisitoPagamentoX402,
} from '../src/x402/tipos-x402.ts';
import { createValidadorContrato } from './load-esquemas.ts';

const validar = createValidadorContrato();
const AGORA_INICIAL = new Date('2026-12-28T12:00:00Z');

function createEnvelopeTeste(ofertaId: string, identificador: string, extraPayload: Record<string, unknown> = {}): string {
  const oferta = findOfertaPorId(ofertaId);
  assert.ok(oferta);
  const payTo = resolveEnderecoRecebedor(oferta.fornecedorId, ENDERECOS_RECEBEDORES_PADRAO);
  assert.ok(payTo);
  const envelope: EnvelopePagamentoX402 = {
    x402Version: 2,
    accepted: {
      scheme: 'exact',
      network: REDE_BASE_SEPOLIA,
      amount: String(oferta.precoCentavos),
      asset: ATIVO_USDC_BASE_SEPOLIA,
      payTo,
      maxTimeoutSeconds: 300,
    },
    payload: { nonce: 'nonce-teste-0001', ...extraPayload },
    extensions: {
      'payment-identifier': {
        info: {
          id: identificador,
        },
      },
    },
  };
  return encodeCabecalhoBase64(envelope);
}

test('POST /ofertas/:ofertaId/comprar sem PAYMENT-SIGNATURE devolve 402 com PAYMENT-REQUIRED e payment-identifier', async () => {
  const app = createApp({ obterAgora: () => AGORA_INICIAL });
  const resposta = await app.request('/ofertas/ofe-peca-01/comprar', { method: 'POST' });
  assert.equal(resposta.status, 402);

  const cabecalho = resposta.headers.get('PAYMENT-REQUIRED');
  assert.ok(cabecalho);
  const requisito = JSON.parse(Buffer.from(cabecalho, 'base64').toString('utf8')) as RequisitoPagamentoX402;
  assert.equal(requisito.x402Version, 2);
  assert.equal(requisito.accepts[0].network, REDE_BASE_SEPOLIA);
  assert.equal(requisito.accepts[0].asset, ATIVO_USDC_BASE_SEPOLIA);
  assert.equal(requisito.accepts[0].amount, '280000');
  assert.equal(requisito.accepts[0].payTo, ENDERECOS_RECEBEDORES_PADRAO['forn-rolamentos']);
  assert.equal(requisito.extensions['payment-identifier'].info.required, true);
});

test('compra confirmada de diagnostico com e sem peca, peca e tecnico cumpre entrega.schema.json', async () => {
  const appComPeca = createApp({ perfilLaudo: 'falha_5_dias', obterAgora: () => AGORA_INICIAL });
  const resDiagComPeca = await appComPeca.request('/ofertas/ofe-diag-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-diag-01', 'id-pagamento-diag-com-peca-0001') },
  });
  assert.equal(resDiagComPeca.status, 200);
  assert.ok(resDiagComPeca.headers.get('PAYMENT-RESPONSE'));
  const diagComPeca = (await resDiagComPeca.json()) as EntregaDiagnostico;
  assert.equal(validar('entrega', diagComPeca), true);
  assert.equal(diagComPeca.diagnostico.precisaPeca, true);
  if (diagComPeca.diagnostico.precisaPeca) {
    assert.equal(diagComPeca.diagnostico.codigoPeca, 'ROL-6205');
  }

  const appSemPeca = createApp({ perfilLaudo: 'parafuso_solto', obterAgora: () => AGORA_INICIAL });
  const resDiagSemPeca = await appSemPeca.request('/ofertas/ofe-diag-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-diag-01', 'id-pagamento-diag-sem-peca-0002') },
  });
  assert.equal(resDiagSemPeca.status, 200);
  const diagSemPeca = (await resDiagSemPeca.json()) as EntregaDiagnostico;
  assert.equal(validar('entrega', diagSemPeca), true);
  assert.equal(diagSemPeca.diagnostico.precisaPeca, false);
  assert.equal('codigoPeca' in diagSemPeca.diagnostico, false);

  const resPeca = await appComPeca.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-peca-01', 'id-pagamento-peca-0003-abcdef') },
  });
  assert.equal(resPeca.status, 200);
  const entregaPeca = (await resPeca.json()) as EntregaPeca;
  assert.equal(validar('entrega', entregaPeca), true);
  assert.equal(entregaPeca.previsaoEntregaEm, '2026-12-30T12:00:00.000Z');

  const ofertaTecnico = findOfertaPorId('ofe-tec-01');
  assert.ok(ofertaTecnico && ofertaTecnico.tipo === 'tecnico');
  const resTecnico = await appComPeca.request('/ofertas/ofe-tec-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-tec-01', 'id-pagamento-tecnico-0004-xyz') },
  });
  assert.equal(resTecnico.status, 200);
  const entregaTecnico = (await resTecnico.json()) as EntregaTecnico;
  assert.equal(validar('entrega', entregaTecnico), true);
  assert.equal(entregaTecnico.agendadoPara, ofertaTecnico.atendimentoEm);
});

test('reenvio do mesmo pagamento devolve mesma entrega e PAYMENT-RESPONSE mesmo apos expirar oferta sem chamar facilitador de novo', async () => {
  let chamadasVerify = 0;
  let chamadasSettle = 0;
  const facilitadorBase = createFacilitadorMemoria();
  const facilitadorEspiao: FacilitadorX402 = {
    async verify(envelope, requisito) {
      chamadasVerify += 1;
      return facilitadorBase.verify(envelope, requisito);
    },
    async settle(envelope, requisito) {
      chamadasSettle += 1;
      return facilitadorBase.settle(envelope, requisito);
    },
  };

  let agora = AGORA_INICIAL;
  const app = createApp({ facilitador: facilitadorEspiao, obterAgora: () => agora });
  const comprovante = createEnvelopeTeste('ofe-peca-01', 'id-pagamento-repetido-0001-xyz');

  const primeira = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': comprovante },
  });
  assert.equal(primeira.status, 200);
  const cabecalhoResposta1 = primeira.headers.get('PAYMENT-RESPONSE');
  const corpo1 = (await primeira.json()) as EntregaPeca;
  assert.equal(chamadasVerify, 1);
  assert.equal(chamadasSettle, 1);

  agora = new Date('2028-01-01T00:00:00Z');
  const segunda = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': comprovante },
  });
  assert.equal(segunda.status, 200);
  const cabecalhoResposta2 = segunda.headers.get('PAYMENT-RESPONSE');
  const corpo2 = (await segunda.json()) as EntregaPeca;
  assert.equal(corpo2.comprovanteId, corpo1.comprovanteId);
  assert.equal(cabecalhoResposta2, cabecalhoResposta1);
  assert.equal(chamadasVerify, 1);
  assert.equal(chamadasSettle, 1);
});

test('mesmo payment-identifier com payload alterado ou oferta diferente responde 409', async () => {
  const app = createApp({ obterAgora: () => AGORA_INICIAL });
  const identificador = 'id-pagamento-conflito-0001-abc';

  const primeira = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-peca-01', identificador, { nonce: 'nonce-1' }) },
  });
  assert.equal(primeira.status, 200);

  const outroConteudo = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-peca-01', identificador, { nonce: 'nonce-2' }) },
  });
  assert.equal(outroConteudo.status, 409);

  const outraOferta = await app.request('/ofertas/ofe-diag-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-diag-01', identificador, { nonce: 'nonce-1' }) },
  });
  assert.equal(outraOferta.status, 409);
});

test('cenário confirmacao_perdida liquida peça uma vez, responde 504 na primeira e 200 no reenvio', async () => {
  let chamadasSettle = 0;
  const facilitadorBase = createFacilitadorMemoria();
  const facilitadorEspiao: FacilitadorX402 = {
    verify: (envelope, requisito) => facilitadorBase.verify(envelope, requisito),
    async settle(envelope, requisito) {
      chamadasSettle += 1;
      return facilitadorBase.settle(envelope, requisito);
    },
  };

  const repositorioCenario = createRepositorioCenarioEmMemoria('confirmacao_perdida');
  const app = createApp({ repositorioCenario, facilitador: facilitadorEspiao, obterAgora: () => AGORA_INICIAL });
  const comprovante = createEnvelopeTeste('ofe-peca-01', 'id-pagamento-cenario-3-0001-xyz');

  const primeira = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': comprovante },
  });
  assert.equal(primeira.status, 504);
  assert.equal(chamadasSettle, 1);

  const segunda = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': comprovante },
  });
  assert.equal(segunda.status, 200);
  assert.ok(segunda.headers.get('PAYMENT-RESPONSE'));
  const entrega = (await segunda.json()) as EntregaPeca;
  assert.equal(validar('entrega', entrega), true);
  assert.equal(chamadasSettle, 1);
});

test('recusa oferta inexistente (404), expirada (410), pagamento recusado (402) e nao expoe GET /entregas/:id', async () => {
  const app = createApp({ obterAgora: () => AGORA_INICIAL });

  const inexistente = await app.request('/ofertas/ofe-nao-existe/comprar', { method: 'POST' });
  assert.equal(inexistente.status, 404);

  const expirada = await app.request('/ofertas/ofe-peca-expirada/comprar', { method: 'POST' });
  assert.equal(expirada.status, 410);

  const semIdentificador = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': encodeCabecalhoBase64({ x402Version: 2 }) },
  });
  assert.equal(semIdentificador.status, 402);

  const appRecusa = createApp({ facilitador: createFacilitadorMemoria({ recusar: true }), obterAgora: () => AGORA_INICIAL });
  const recusada = await appRecusa.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': createEnvelopeTeste('ofe-peca-01', 'id-pagamento-recusado-0001-abc') },
  });
  assert.equal(recusada.status, 402);

  const rotaRemovida = await app.request('/entregas/comp-123');
  assert.equal(rotaRemovida.status, 404);
});

test('chamadas concorrentes com mesmo payment-identifier liquidam uma única vez e devolvem o mesmo comprovanteId', async () => {
  let chamadasVerify = 0;
  let chamadasSettle = 0;
  const facilitadorBase = createFacilitadorMemoria();
  const facilitadorEspiao: FacilitadorX402 = {
    async verify(envelope, requisito) {
      chamadasVerify += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));
      return facilitadorBase.verify(envelope, requisito);
    },
    async settle(envelope, requisito) {
      chamadasSettle += 1;
      await new Promise((resolve) => setTimeout(resolve, 15));
      return facilitadorBase.settle(envelope, requisito);
    },
  };

  const app = createApp({ facilitador: facilitadorEspiao, obterAgora: () => AGORA_INICIAL });
  const comprovante = createEnvelopeTeste('ofe-peca-01', 'id-pagamento-concorrente-0001-xyz');

  const [primeira, segunda] = await Promise.all([
    app.request('/ofertas/ofe-peca-01/comprar', { method: 'POST', headers: { 'PAYMENT-SIGNATURE': comprovante } }),
    app.request('/ofertas/ofe-peca-01/comprar', { method: 'POST', headers: { 'PAYMENT-SIGNATURE': comprovante } }),
  ]);

  assert.equal(primeira.status, 200);
  assert.equal(segunda.status, 200);
  const corpo1 = (await primeira.json()) as EntregaPeca;
  const corpo2 = (await segunda.json()) as EntregaPeca;
  assert.equal(corpo2.comprovanteId, corpo1.comprovanteId);
  assert.equal(segunda.headers.get('PAYMENT-RESPONSE'), primeira.headers.get('PAYMENT-RESPONSE'));
  assert.equal(chamadasVerify, 1);
  assert.equal(chamadasSettle, 1);
});

test('facilitador em memoria recusa envelope sem accepted ou com requisitos divergentes', async () => {
  const app = createApp({ obterAgora: () => AGORA_INICIAL });
  const semAccepted = encodeCabecalhoBase64({
    x402Version: 2,
    extensions: { 'payment-identifier': { info: { id: 'id-sem-accepted-0001-xyz' } } },
  });
  const resSemAccepted = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': semAccepted },
  });
  assert.equal(resSemAccepted.status, 402);

  const valorDivergente = encodeCabecalhoBase64({
    x402Version: 2,
    accepted: {
      scheme: 'exact',
      network: REDE_BASE_SEPOLIA,
      amount: '1',
      asset: ATIVO_USDC_BASE_SEPOLIA,
      payTo: ENDERECOS_RECEBEDORES_PADRAO['forn-rolamentos'],
      maxTimeoutSeconds: 300,
    },
    extensions: { 'payment-identifier': { info: { id: 'id-valor-divergente-0001-xyz' } } },
  });
  const resValorDivergente = await app.request('/ofertas/ofe-peca-01/comprar', {
    method: 'POST',
    headers: { 'PAYMENT-SIGNATURE': valorDivergente },
  });
  assert.equal(resValorDivergente.status, 402);
});
