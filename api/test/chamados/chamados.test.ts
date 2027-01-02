import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Chamado } from '../../src/chamados/read-chamado.ts';
import { pendente, recusada, usada } from '../aprovacoes/create-servicos-compra.ts';
import { loginComo } from '../create-dependencias.ts';
import { readContrato } from '../load-contratos.ts';
import { createCompra, createServicosChamado, evento, normalizacao, pecaPaga, readEvento } from './create-eventos.ts';

const ROTA = '/chamados/cha-0001';
const DEPOIS = new Date('2026-12-29T12:30:00Z');
const readErro = async (resposta: Response) => [resposta.status, ((await resposta.json()) as { erro: string }).erro];

async function readChamado(servicos: Parameters<typeof createServicosChamado>[0]): Promise<Chamado> {
  const resposta = await createServicosChamado(servicos).app.request(ROTA, loginComo('usu-bia'));
  assert.equal(resposta.status, 200);
  return (await resposta.json()) as Chamado;
}

test('as etapas vêm em ordem, com o trecho do manual e a conta da decisão', async () => {
  const nomes = ['entrega', 'decisao', 'confirmacao', 'manual', 'pagamento'];
  const { etapas, abertoEm, maquinaNome } = await readChamado({
    eventos: [...nomes.map(readEvento), normalizacao, evento('alerta', '2026-12-29T12:00:00.000Z')],
  });
  assert.deepEqual(
    etapas.map(({ etapa }) => etapa),
    ['alerta', 'manual', 'decisao', 'pagamento', 'confirmacao', 'entrega', 'normalizacao'],
  );
  assert.deepEqual([etapas[1]?.trechoManual?.pagina, etapas[1]?.trechoManual?.documento], [12, 'manual-m204.pdf']);
  assert.deepEqual(etapas[2]?.contaDecisao, { custoParadaCentavos: 6_400_000, custoReparoCentavos: 385_000, prazoHoras: 119 });
  assert.equal(etapas[3]?.fornecedorNome, 'Rolamentos Fictícia');
  assert.deepEqual([abertoEm, maquinaNome], ['2026-12-29T12:00:00.000Z', 'Motor M-204']);
});

test('a compra vem de pagamentos mesmo sem a etapa no histórico, com comprovante e transação', async () => {
  const { compras, etapas } = await readChamado({ compras: [pecaPaga] });
  assert.equal(etapas.length, 1);
  assert.ok(compras.estado === 'disponivel');
  const [compra] = compras.dados;
  assert.deepEqual([compra?.tipo, compra?.estado, compra?.fornecedorNome], ['peca', 'confirmada', 'Rolamentos Fictícia']);
  assert.equal(compra?.txHash, pecaPaga.resultado.txHash);
  assert.equal(compra?.entrega?.comprovanteId, 'comp-0002');
});

test('o diagnóstico comprado aparece, e a ordem é diagnóstico, peça e técnico', async () => {
  const entrega = readContrato('exemplos/entrega/valido-diagnostico.json');
  const { compras } = await readChamado({ compras: [pecaPaga, createCompra('diagnostico', { entrega })] });
  assert.ok(compras.estado === 'disponivel');
  assert.deepEqual(
    compras.dados.map(({ tipo }) => tipo),
    ['diagnostico', 'peca'],
  );
  assert.equal(compras.dados[0]?.entrega?.diagnostico?.causaProvavel, entrega.diagnostico.causaProvavel);
});

test('compra confirmada sem comprovante, sem transação ou de outro chamado não é mostrada como certa', async () => {
  for (const resultado of [{ entrega: undefined }, { txHash: '0x1' }, { chaveCompra: 'cha-0009:peca' }]) {
    const { compras, situacao } = await readChamado({ compras: [createCompra('peca', resultado)] });
    assert.deepEqual([compras.estado, situacao.estado], ['indisponivel', 'indisponivel']);
  }
});

test('a situação sai das compras, das aprovações e das etapas', async () => {
  const pessoa = readEvento('precisa-de-uma-pessoa');
  const conferindo = createCompra('peca', { estado: 'pendente', motivo: 'confirmacao_pendente', txHash: undefined, entrega: undefined });
  const falhou = createCompra('peca', { estado: 'recusada', motivo: 'vendedor_indisponivel', txHash: undefined, entrega: undefined });
  const falha = (etapa: 'confirmacao' | 'reserva' | 'verificacao', estado: string) => evento(etapa, '2026-12-29T12:25:00.000Z', { estado });
  const naoAutorizada = createCompra('peca', {
    estado: 'recusada',
    motivo: 'fornecedor_nao_autorizado',
    txHash: undefined,
    entrega: undefined,
  });
  const esperando = createCompra('peca', { estado: 'aguardando_aprovacao', txHash: undefined, entrega: undefined });
  const reaberta = { ...recusada, reabertaEm: '2026-12-29T12:24:00Z' };
  const casos: [string, Parameters<typeof createServicosChamado>[0], string][] = [
    ['só o alerta', {}, 'em_andamento'],
    ['esperando decisão', { aprovacoes: [pendente] }, 'esperando_aprovacao'],
    ['aprovação vencida', { aprovacoes: [pendente], agora: DEPOIS }, 'aprovacao_vencida'],
    ['recusada', { aprovacoes: [recusada] }, 'precisa_de_uma_pessoa'],
    ['recusada e reaberta', { aprovacoes: [reaberta] }, 'em_andamento'],
    [
      'recusada, com pedido de ajuda, e reaberta',
      { eventos: [evento('alerta'), pessoa], aprovacoes: [reaberta], compras: [esperando] },
      'em_andamento',
    ],
    [
      'reaberta e falhou de novo',
      { aprovacoes: [reaberta], compras: [createCompra('peca', { ...falhou.resultado, atualizadoEm: '2026-12-29T12:30:00Z' })] },
      'precisa_de_uma_pessoa',
    ],
    ['aprovada sem concluir', { aprovacoes: [usada], compras: [falhou] }, 'falta_concluir'],
    ['aprovada sem concluir, fora do prazo', { aprovacoes: [usada], compras: [falhou], agora: DEPOIS }, 'aprovacao_vencida'],
    ['compra não permitida, sem pedido de ajuda', { compras: [naoAutorizada] }, 'precisa_de_uma_pessoa'],
    ['recusa antes de haver compra', { eventos: [evento('alerta'), falha('verificacao', 'recusada')] }, 'precisa_de_uma_pessoa'],
    [
      'falha registrada não apaga o pedido de ajuda',
      { eventos: [evento('alerta'), pessoa, falha('confirmacao', 'recusada'), falha('reserva', 'liberada')] },
      'precisa_de_uma_pessoa',
    ],
    ['aprovação antiga de compra paga', { aprovacoes: [pendente], compras: [pecaPaga], agora: DEPOIS }, 'em_andamento'],
    ['pagamento sem confirmação', { compras: [conferindo] }, 'conferindo_pagamento'],
    ['agente pediu ajuda', { eventos: [evento('alerta'), pessoa] }, 'precisa_de_uma_pessoa'],
    ['pediu ajuda com pagamento pendente', { eventos: [evento('alerta'), pessoa], compras: [conferindo] }, 'precisa_de_uma_pessoa'],
    ['seguiu depois do pedido', { eventos: [pessoa, evento('decisao', '2026-12-29T12:20:00.000Z')] }, 'em_andamento'],
    [
      'seguiu sem gravar etapa',
      { eventos: [evento('alerta'), pessoa], compras: [createCompra('peca', { atualizadoEm: '2026-12-29T12:20:00Z' })] },
      'em_andamento',
    ],
    ['técnico contratado', { compras: [pecaPaga, createCompra('tecnico')] }, 'reparo_agendado'],
    ['voltou ao normal', { eventos: [evento('alerta'), pessoa, normalizacao], aprovacoes: [recusada] }, 'resolvido'],
  ];
  for (const [nome, servicos, situacao] of casos) {
    assert.deepEqual((await readChamado(servicos)).situacao, { estado: 'disponivel', dados: situacao }, nome);
  }
});

test('a compra que espera mostra o estado da aprovação dela', async () => {
  const esperando = createCompra('peca', { estado: 'aguardando_aprovacao', txHash: undefined, entrega: undefined });
  for (const [aprovacao, agora, estado] of [
    [pendente, undefined, 'pendente'],
    [pendente, DEPOIS, 'expirada'],
    [recusada, undefined, 'recusada'],
    [{ ...recusada, reabertaEm: '2026-12-29T12:08:00Z' }, undefined, 'reaberta'],
  ] as const) {
    const { compras } = await readChamado({ compras: [esperando], aprovacoes: [aprovacao], ...(agora ? { agora } : {}) });
    assert.ok(compras.estado === 'disponivel');
    assert.equal(compras.dados[0]?.aprovacao, estado);
  }
});

test('sem pagamentos ou sem mandatos, a situação não é inventada e as etapas continuam', async () => {
  for (const servico of ['pagamentos', 'mandatos'] as const) {
    const { app, dependencias } = createServicosChamado({ compras: [createCompra('peca', { estado: 'aguardando_aprovacao' })] });
    if (servico === 'pagamentos') dependencias.pagamentos.listCompras = () => Promise.reject(new Error('fora do ar'));
    else dependencias.mandatos.listAprovacoes = () => Promise.reject(new Error('fora do ar'));
    const chamado = (await (await app.request(ROTA, loginComo('usu-ana'))).json()) as Chamado;
    assert.deepEqual([chamado.situacao.estado, chamado.etapas.length], ['indisponivel', 1], servico);
    const esperado = servico === 'mandatos' ? 'indisponivel' : undefined;
    assert.equal(chamado.compras.estado === 'disponivel' ? chamado.compras.dados[0]?.aprovacao : undefined, esperado);
  }
});

test('chamado inexistente ou de outra empresa responde 404, mesmo se o histórico devolver o dado', async () => {
  const { app, consultas } = createServicosChamado();
  assert.deepEqual(await readErro(await app.request('/chamados/cha-nada', loginComo('usu-ana'))), [404, 'nao_encontrado']);
  assert.deepEqual(await readErro(await app.request(ROTA, loginComo('usu-caio', 'emp-outra'))), [404, 'nao_encontrado']);
  assert.deepEqual(consultas, [
    { empresaId: 'emp-alimentos-ficticia', chamadoId: 'cha-nada' },
    { empresaId: 'emp-outra', chamadoId: 'cha-0001' },
  ]);
});

test('a lista traz os chamados da empresa, do mais novo para o mais antigo', async () => {
  const novo = evento('alerta', '2026-12-30T12:00:00.000Z', { chamadoId: 'cha-0002' });
  const alheio = evento('alerta', '2026-12-31T12:00:00.000Z', { chamadoId: 'cha-0003', empresaId: 'emp-outra' });
  const { app } = createServicosChamado({ eventos: [evento('alerta'), normalizacao, novo, alheio] });
  assert.deepEqual(await (await app.request('/chamados', loginComo('usu-bia'))).json(), {
    chamados: [
      { chamadoId: 'cha-0002', maquinaNome: 'Motor M-204', abertoEm: '2026-12-30T12:00:00.000Z', resolvidoEm: null },
      { chamadoId: 'cha-0001', maquinaNome: 'Motor M-204', abertoEm: '2026-12-29T12:00:00.000Z', resolvidoEm: normalizacao.instante },
    ],
  });
});

test('etapa malformada é ignorada e registrada, sem esconder as outras', async () => {
  const { app, registros } = createServicosChamado({
    eventos: [evento('alerta'), { etapa: 'outra' }, null, evento('manual', undefined, { eventoId: 'cha-0009:manual:1' })],
  });
  const chamado = (await (await app.request(ROTA, loginComo('usu-ana'))).json()) as Chamado;
  assert.equal(chamado.etapas.length, 1);
  assert.deepEqual(registros[0], { evento: 'etapas_ignoradas', servicoChamado: 'historico', quantidade: 3 });
});

test('campo que não está no contrato não chega à tela', async () => {
  const { etapas } = await readChamado({ eventos: [evento('alerta', undefined, { interno: 'não sai daqui', origem: 'sensor' })] });
  assert.deepEqual(Object.keys(etapas[0] ?? {}).toSorted(), ['descricao', 'etapa', 'eventoId', 'instante']);
});

test('histórico fora do ar responde 503', async () => {
  for (const rota of ['/chamados', ROTA]) {
    const { app } = createServicosChamado({ eventos: 'quebrado' });
    assert.deepEqual(await readErro(await app.request(rota, loginComo('usu-ana'))), [503, 'servico_indisponivel']);
  }
});

test('duas compras do mesmo tipo não são mostradas como certas', async () => {
  assert.equal((await readChamado({ compras: [pecaPaga, pecaPaga] })).compras.estado, 'indisponivel');
});
