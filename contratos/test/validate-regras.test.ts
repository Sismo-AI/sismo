import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createValidador, listPasta, readJson } from './load-contratos.ts';

const isValido = createValidador();
const readValidos = (nome: string) =>
  listPasta(`exemplos/${nome}/`)
    .filter((arquivo) => arquivo.startsWith('valido-'))
    .map((arquivo) => readJson(`exemplos/${nome}/${arquivo}`));

test('o agente não consegue enviar valor, destinatário nem chave de compra', () => {
  const pedido = readJson('exemplos/pedido-compra/valido-peca.json');
  for (const campo of ['valorCentavos', 'precoCentavos', 'valorUsdcAtomico', 'destinatario', 'payTo', 'chaveCompra', 'autorizacaoId']) {
    assert.equal(isValido('pedido-compra', { ...pedido, [campo]: 1 }), false, campo);
  }
});

test('na escala da demonstração, 1 centavo vale 1 unidade mínima de USDC', () => {
  for (const resultado of readValidos('resultado-compra')) {
    if (resultado.valorUsdcAtomico === undefined) continue;
    assert.equal(resultado.valorUsdcAtomico, String(resultado.valorCentavos));
  }
});

test('a chave de compra pertence ao chamado', () => {
  for (const resultado of readValidos('resultado-compra')) {
    if (resultado.chaveCompra === undefined) continue;
    assert.ok(String(resultado.chaveCompra).startsWith(`${String(resultado.chamadoId)}:`));
  }
});

test('a jornada completa cabe na autorização da demonstração', () => {
  const autorizacao = readJson('exemplos/pedido-autorizacao/valido-demonstracao.json');
  const precos = readValidos('oferta').map((oferta) => Number(oferta.precoCentavos));
  assert.ok(precos.every((preco) => preco <= Number(autorizacao.limitePorCompraCentavos)));
  assert.ok(precos.reduce((soma, preco) => soma + preco, 0) <= Number(autorizacao.orcamentoTotalCentavos));
});

test('o aviso para continuar não leva resultado, valor nem oferta', () => {
  const aviso = readJson('exemplos/retomada-chamado/valido-compra-retomada.json');
  for (const campo of ['estado', 'resultado', 'valorCentavos', 'ofertaId', 'fornecedorId', 'aprovacaoId']) {
    assert.equal(isValido('retomada-chamado', { ...aviso, [campo]: 'apr-0001' }), false, campo);
  }
});

test('reabrir não aprova nem muda a compra', () => {
  const pedido = readJson('exemplos/pedido-reabertura/valido-administrador.json');
  for (const campo of ['decisao', 'valorCentavos', 'ofertaId', 'fornecedorId']) {
    assert.equal(isValido('pedido-reabertura', { ...pedido, [campo]: 1 }), false, campo);
  }
});

test('a visita do técnico acontece na data da oferta', () => {
  const oferta = readJson('exemplos/oferta/valido-tecnico.json');
  const entrega = readJson('exemplos/entrega/valido-tecnico.json');
  assert.equal(entrega.ofertaId, oferta.ofertaId);
  assert.equal(entrega.agendadoPara, oferta.atendimentoEm);
});

test('os eventos do histórico pertencem ao chamado e não se repetem', () => {
  const eventos = readValidos('evento-chamado');
  for (const evento of [...eventos, ...readValidos('retomada-chamado')]) {
    for (const campo of [evento.eventoId, evento.chaveCompra ?? evento.eventoId])
      assert.ok(String(campo).startsWith(`${String(evento.chamadoId)}:`));
  }
  assert.equal(new Set(eventos.map((evento) => evento.eventoId)).size, eventos.length);
});

test('toda etapa de dinheiro diz motivo, autorização, valor e estado', () => {
  const pagamento = readJson('exemplos/evento-chamado/valido-pagamento.json');
  for (const etapa of ['reserva', 'pagamento', 'confirmacao']) {
    for (const campo of ['motivo', 'estado', 'autorizacaoId', 'chaveCompra', 'valorCentavos']) {
      const incompleto = Object.fromEntries(Object.entries({ ...pagamento, etapa }).filter(([nome]) => nome !== campo));
      assert.equal(isValido('evento-chamado', incompleto), false, `${etapa} sem ${campo}`);
    }
  }
});

test('a verificação diz qual autorização foi consultada', () => {
  const { autorizacaoId, ...semAutorizacao } = {
    ...readJson('exemplos/evento-chamado/valido-pagamento.json'),
    etapa: 'verificacao',
  } as Record<string, unknown>;
  for (const motivo of ['dentro_do_limite', 'aprovada_pelo_usuario', 'acima_do_limite_por_compra', 'orcamento_excedido']) {
    assert.equal(isValido('evento-chamado', { ...semAutorizacao, motivo }), false, motivo);
    assert.equal(isValido('evento-chamado', { ...semAutorizacao, motivo, autorizacaoId }), true, motivo);
  }
  assert.equal(isValido('evento-chamado', { ...semAutorizacao, motivo: 'autorizacao_inexistente', estado: 'recusada' }), true);
});

test('só a recusa antes da oferta fica sem a compra', () => {
  const recusa = readJson('exemplos/evento-chamado/valido-vendedor-fora-do-ar.json');
  assert.equal(isValido('evento-chamado', { ...recusa, motivo: 'oferta_inexistente' }), true);
  assert.equal(isValido('evento-chamado', { ...recusa, motivo: 'fornecedor_nao_autorizado' }), false);
  assert.equal(isValido('evento-chamado', { ...recusa, estado: 'pendente' }), false);
});

test('o instante do histórico só aceita UTC com três casas de milissegundos', () => {
  const evento = readJson('exemplos/evento-chamado/valido-manual.json');
  for (const instante of ['2026-12-29T12:00:00Z', '2026-12-29T12:00:00.1Z', '2026-12-29T12:00:00.000-03:00', '2026-13-29T12:00:00.000Z']) {
    assert.equal(isValido('evento-chamado', { ...evento, instante }), false, instante);
  }
});

test('dinheiro com casas decimais, negativo ou zero é recusado', () => {
  const oferta = readJson('exemplos/oferta/valido-peca.json');
  for (const precoCentavos of [2800.5, -1, 0, '280000']) {
    assert.equal(isValido('oferta', { ...oferta, precoCentavos }), false, String(precoCentavos));
  }
});

test('a mensagem do chat não leva valor, oferta, papel nem aprovação', () => {
  const mensagem = readJson('exemplos/mensagem-chat/valido-pergunta.json');
  for (const campo of ['valorCentavos', 'ofertaId', 'fornecedorId', 'aprovacaoId', 'limitePorCompraCentavos', 'papel']) {
    assert.equal(isValido('mensagem-chat', { ...mensagem, [campo]: 'apr-0001' }), false, campo);
  }
});

test('a mensagem do chat aceita 500 caracteres e recusa 501', () => {
  const mensagem = readJson('exemplos/mensagem-chat/valido-pergunta.json');
  assert.equal(isValido('mensagem-chat', { ...mensagem, texto: 'á'.repeat(500) }), true);
  assert.equal(isValido('mensagem-chat', { ...mensagem, texto: 'á'.repeat(501) }), false);
});

test('a chamada ao agente só aceita os dados do próprio tipo', () => {
  const chamadas = readValidos('chamada-agente');
  for (const { tipo } of chamadas) {
    for (const { tipo: outro, dados } of chamadas)
      assert.equal(isValido('chamada-agente', { tipo, dados }), tipo === outro, `${String(tipo)} com ${String(outro)}`);
  }
});

test('as leituras do exemplo vão da mais antiga para a mais nova', () => {
  for (const { leituras } of readValidos('lista-leituras')) {
    const instantes = (leituras as { medidoEm: string }[]).map((leitura) => Date.parse(leitura.medidoEm));
    assert.deepEqual(
      instantes,
      [...instantes].sort((a, b) => a - b),
    );
  }
});

test('a compra listada é a mesma que foi entregue', () => {
  type Compra = { fornecedorId: string; ofertaId: string; resultado: { entrega?: { fornecedorId: string; ofertaId: string } } };
  for (const { compras } of readValidos('lista-compras')) {
    for (const { fornecedorId, ofertaId, resultado } of compras as Compra[]) {
      if (!resultado.entrega) continue;
      assert.deepEqual([resultado.entrega.fornecedorId, resultado.entrega.ofertaId], [fornecedorId, ofertaId]);
    }
  }
});

test('as compras de um chamado são dele e de tipos diferentes', () => {
  for (const { compras } of readValidos('lista-compras')) {
    const chaves = (compras as { resultado: { chaveCompra: string; chamadoId: string } }[]).map(({ resultado }) => {
      assert.ok(resultado.chaveCompra.startsWith(`${resultado.chamadoId}:`));
      return resultado.chaveCompra;
    });
    assert.equal(new Set(chaves).size, chaves.length);
  }
});
