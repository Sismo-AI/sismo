import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.ts';
import { readLaudoDiagnostico } from '../src/catalogo.ts';
import { changeCenarioDemonstracao, createRepositorioCenarioEmMemoria } from '../src/simulacao.ts';
import type { Oferta } from '../src/tipos.ts';
import { createValidadorContrato, readJsonContrato } from './load-esquemas.ts';

const validar = createValidadorContrato();
const AGORA_FIXO = new Date('2026-12-28T12:00:00Z');
const obterAgora = () => AGORA_FIXO;

test('GET /saude responde ok', async () => {
  const app = createApp({ obterAgora });
  const resposta = await app.request('/saude');
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), { estado: 'ok' });
});

test('GET /ofertas no cenário reparo_concluido cumpre lista-ofertas.schema.json e regras por tipo', async () => {
  const app = createApp({ obterAgora });
  const resposta = await app.request('/ofertas');
  assert.equal(resposta.status, 200);
  const corpo = (await resposta.json()) as { ofertas: Oferta[] };
  assert.equal(validar('lista-ofertas', corpo), true);
  assert.ok(corpo.ofertas.length > 0);
  assert.equal(
    corpo.ofertas.some((o) => o.ofertaId === 'ofe-peca-expirada'),
    false,
  );
  assert.equal(
    corpo.ofertas.some((o) => o.ofertaId === 'ofe-peca-99'),
    false,
  );
  for (const oferta of corpo.ofertas) {
    assert.equal('payTo' in oferta, false);
    assert.equal('destinatario' in oferta, false);
    if (oferta.tipo === 'tecnico') {
      assert.equal(typeof oferta.atendimentoEm, 'string');
    } else if (oferta.tipo === 'peca') {
      assert.equal(typeof oferta.codigoPeca, 'string');
      assert.equal('atendimentoEm' in oferta, false);
    } else {
      assert.equal('atendimentoEm' in oferta, false);
      assert.equal('codigoPeca' in oferta, false);
    }
  }
});

test('GET /ofertas no cenário confirmacao_perdida lista ofertas normais', async () => {
  const repositorioCenario = createRepositorioCenarioEmMemoria('confirmacao_perdida');
  const app = createApp({ repositorioCenario, obterAgora });
  const resposta = await app.request('/ofertas');
  assert.equal(resposta.status, 200);
  const corpo = (await resposta.json()) as { ofertas: Oferta[] };
  assert.equal(validar('lista-ofertas', corpo), true);
  assert.equal(
    corpo.ofertas.some((o) => o.ofertaId === 'ofe-peca-01'),
    true,
  );
  assert.equal(
    corpo.ofertas.some((o) => o.ofertaId === 'ofe-peca-99'),
    false,
  );
});

test('cenário compra_bloqueada lista só ofe-peca-99 como peça, mas GET /ofertas/ofe-peca-01 continua valendo', async () => {
  const repositorioCenario = createRepositorioCenarioEmMemoria('compra_bloqueada');
  const app = createApp({ repositorioCenario, obterAgora });

  const respostaLista = await app.request('/ofertas');
  assert.equal(respostaLista.status, 200);
  const corpo = (await respostaLista.json()) as { ofertas: Oferta[] };
  assert.equal(validar('lista-ofertas', corpo), true);
  const pecas = corpo.ofertas.filter((o) => o.tipo === 'peca');
  assert.equal(pecas.length, 1);
  assert.equal(pecas[0].ofertaId, 'ofe-peca-99');
  assert.equal(pecas[0].precoCentavos, 900000);

  const respostaDetalhe = await app.request('/ofertas/ofe-peca-01');
  assert.equal(respostaDetalhe.status, 200);
  const detalhe = await respostaDetalhe.json();
  assert.equal(validar('oferta', detalhe), true);
  assert.equal((detalhe as Oferta).ofertaId, 'ofe-peca-01');
});

test('GET /ofertas/ofe-peca-expirada devolve a oferta vencida para pagamentos detectar expiração', async () => {
  const app = createApp({ obterAgora });
  const resposta = await app.request('/ofertas/ofe-peca-expirada');
  assert.equal(resposta.status, 200);
  const corpo = await resposta.json();
  assert.equal(validar('oferta', corpo), true);
  assert.equal((corpo as Oferta).ofertaId, 'ofe-peca-expirada');
});

test('GET /ofertas aplica filtros por codigoPeca e tipo e recusa tipo inválido', async () => {
  const app = createApp({ obterAgora });

  const porPeca = await app.request('/ofertas?codigoPeca=ROL-6205');
  assert.equal(porPeca.status, 200);
  const corpoPeca = (await porPeca.json()) as { ofertas: Oferta[] };
  assert.equal(validar('lista-ofertas', corpoPeca), true);
  assert.ok(corpoPeca.ofertas.length > 0);
  assert.ok(corpoPeca.ofertas.every((o) => o.tipo === 'peca' && o.codigoPeca === 'ROL-6205'));

  const porTipo = await app.request('/ofertas?tipo=peca');
  assert.equal(porTipo.status, 200);
  const corpoTipo = (await porTipo.json()) as { ofertas: Oferta[] };
  assert.equal(validar('lista-ofertas', corpoTipo), true);
  assert.ok(corpoTipo.ofertas.length > 0);
  assert.ok(corpoTipo.ofertas.every((o) => o.tipo === 'peca'));

  const tipoInvalido = await app.request('/ofertas?tipo=invalido');
  assert.equal(tipoInvalido.status, 400);

  const inexistente = await app.request('/ofertas/ofe-inexistente');
  assert.equal(inexistente.status, 404);
});

test('changeCenarioDemonstracao aceita os 3 exemplos válidos, recusa inválidos e recusa demonstração desligada', async () => {
  const repositorio = createRepositorioCenarioEmMemoria();
  const exemplosValidos = [
    'exemplos/cenario-demonstracao/valido-reparo-concluido.json',
    'exemplos/cenario-demonstracao/valido-compra-bloqueada.json',
    'exemplos/cenario-demonstracao/valido-confirmacao-perdida.json',
  ];

  for (const caminho of exemplosValidos) {
    const entrada = readJsonContrato(caminho);
    const resultado = await changeCenarioDemonstracao(entrada, { demonstracaoAtiva: true, repositorio });
    assert.equal(resultado.ok, true);
    if (resultado.ok) {
      assert.equal(validar('cenario-demonstracao', { cenario: resultado.cenario }), true);
      assert.equal(await repositorio.getCenario(), resultado.cenario);
    }
  }

  const desativada = await changeCenarioDemonstracao({ cenario: 'compra_bloqueada' }, { demonstracaoAtiva: false, repositorio });
  assert.equal(desativada.ok, false);
  if (!desativada.ok) {
    assert.equal(desativada.erro, 'demonstracao_desativada');
  }

  const exemplosInvalidos = [
    'exemplos/cenario-demonstracao/invalido-desconhecido.json',
    'exemplos/cenario-demonstracao/invalido-muda-o-limite.json',
  ];
  for (const caminho of exemplosInvalidos) {
    const entrada = readJsonContrato(caminho);
    const resultado = await changeCenarioDemonstracao(entrada, { demonstracaoAtiva: true, repositorio });
    assert.equal(resultado.ok, false);
    if (!resultado.ok) {
      assert.equal(resultado.erro, 'cenario_invalido');
    }
  }

  const naoObjeto = await changeCenarioDemonstracao('compra_bloqueada', { demonstracaoAtiva: true, repositorio });
  assert.equal(naoObjeto.ok, false);
  if (!naoObjeto.ok) {
    assert.equal(naoObjeto.erro, 'cenario_invalido');
  }
});

test('não existe rota HTTP pública para trocar cenário de demonstração', async () => {
  const app = createApp({ obterAgora });
  const respostaPost = await app.request('/simulacao/cenario', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cenario: 'compra_bloqueada' }),
  });
  assert.equal(respostaPost.status, 404);
});

test('readLaudoDiagnostico preenche precisaPeca e codigoPeca corretamente', () => {
  const comPeca = readLaudoDiagnostico('falha_5_dias');
  assert.equal(comPeca.precisaPeca, true);
  if (comPeca.precisaPeca) {
    assert.equal(comPeca.codigoPeca, 'ROL-6205');
  }

  const semPeca = readLaudoDiagnostico('parafuso_solto');
  assert.equal(semPeca.precisaPeca, false);
  assert.equal('codigoPeca' in semPeca, false);

  const rampa = readLaudoDiagnostico('rampa_transitoria');
  assert.equal(rampa.precisaPeca, false);
  assert.equal('codigoPeca' in rampa, false);

  const incerto = readLaudoDiagnostico('diagnostico_incerto');
  assert.equal(incerto.precisaPeca, false);
  assert.equal('codigoPeca' in incerto, false);
});
