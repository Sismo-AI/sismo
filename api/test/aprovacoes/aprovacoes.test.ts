import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AprovacaoDaTela } from '../../src/aprovacoes/read-aprovacoes.ts';
import { enviar, loginComo } from '../create-dependencias.ts';
import { createValidador } from '../load-contratos.ts';
import { conferindo, createServicosCompra, falhou, pendente, recusada, usada, vencida } from './create-servicos-compra.ts';

const isValido = createValidador();
const DECISAO = '/aprovacoes/apr-0001/decisao';
const DEPOIS = new Date('2026-12-29T12:30:00Z');

type App = ReturnType<typeof createServicosCompra>['app'];
const readErro = async (resposta: Response) => [resposta.status, ((await resposta.json()) as { erro: string }).erro];
const readLista = async (app: App, usuario = 'usu-ana') => {
  const resposta = await app.request('/aprovacoes', loginComo(usuario));
  return ((await resposta.json()) as { aprovacoes: AprovacaoDaTela[] }).aprovacoes;
};
const listOperacoes = (chamadas: { operacao: string }[]) => chamadas.map(({ operacao }) => operacao);

test('a lista mostra item, máquina, fornecedor e o que pode ser feito', async () => {
  const [aprovacao] = await readLista(createServicosCompra([pendente]).app, 'usu-bia');
  assert.equal(aprovacao?.descricao, pendente.descricao);
  assert.deepEqual(
    [aprovacao.maquinaNome, aprovacao.fornecedorNome, aprovacao.chamadoId],
    ['Motor M-204', 'Rolamentos Fictícia', 'cha-0001'],
  );
  assert.deepEqual([aprovacao.estado, aprovacao.acao, aprovacao.compra], ['pendente', 'decidir', null]);
});

test('o servidor decide se venceu, mesmo com mandatos ainda dizendo pendente', async () => {
  const [aprovacao] = await readLista(createServicosCompra([pendente], { agora: DEPOIS }).app);
  assert.deepEqual([aprovacao?.estado, aprovacao?.acao], ['expirada', 'pedir_de_novo']);
});

test('cada situação libera só a ação dela', async () => {
  const casos: [string, Parameters<typeof createServicosCompra>, string, string | null][] = [
    ['recusada', [[recusada]], 'reabrir', null],
    ['usada com compra que falhou', [[usada], { compras: falhou }], 'concluir', 'nao_concluida'],
    ['usada sem compra registrada', [[usada]], 'concluir', 'nao_concluida'],
    ['usada, falhou e venceu', [[usada], { compras: falhou, agora: DEPOIS }], 'pedir_de_novo', 'nao_concluida'],
    ['usada com pagamento em conferência', [[usada], { compras: conferindo, agora: DEPOIS }], 'nenhuma', 'conferindo'],
    ['usada com resposta quebrada', [[usada], { compras: { estado: 'outro' } }], 'nenhuma', 'indisponivel'],
  ];
  for (const [nome, argumentos, acao, compra] of casos) {
    const [aprovacao] = await readLista(createServicosCompra(...argumentos).app);
    assert.deepEqual([aprovacao?.acao, aprovacao?.compra], [acao, compra], nome);
  }
});

test('só a aprovação mais nova de cada compra aparece', async () => {
  const nova = { ...pendente, aprovacaoId: 'apr-0002', criadaEm: '2026-12-29T12:05:00Z', expiraEm: '2026-12-29T12:35:00Z' };
  const { app } = createServicosCompra([vencida, nova]);
  assert.deepEqual(
    (await readLista(app)).map(({ aprovacaoId }) => aprovacaoId),
    ['apr-0002'],
  );
  assert.deepEqual(await readErro(await app.request('/aprovacoes/apr-0001/pedir-de-novo', enviar('usu-bia'))), [
    409,
    'aprovacao_substituida',
  ]);
});

test('aprovar retoma a compra e avisa o agente, no formato do contrato', async () => {
  const { app, chamadas } = createServicosCompra([pendente]);
  const resposta = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar', valorCentavos: 1, empresaId: 'emp-outra' }));
  assert.deepEqual(await resposta.json(), { estado: 'aprovada', compra: 'concluida', agenteAvisado: true });
  assert.deepEqual(listOperacoes(chamadas), ['decideAprovacao', 'resumeCompra', 'continueChamado']);
  const formatos = ['decisao-aprovacao', 'pedido-retomada', 'chamada-agente'];
  chamadas.forEach(({ pedido }, posicao) => assert.ok(isValido(formatos[posicao] ?? '', pedido), formatos[posicao]));
});

test('clicar duas vezes em aprovar repete a mesma retomada, com o mesmo aviso', async () => {
  const { app, chamadas } = createServicosCompra([pendente]);
  await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  const segunda = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.equal(segunda.status, 200);
  const avisos = chamadas.filter(({ operacao }) => operacao === 'continueChamado').map(({ pedido }) => pedido);
  assert.deepEqual(avisos[0], avisos[1]);
  const retomadas = chamadas.filter(({ operacao }) => operacao === 'resumeCompra').map(({ pedido }) => pedido);
  assert.deepEqual(retomadas[0], retomadas[1]);
});

test('duas decisões opostas: vale a primeira, e a outra responde 409', async () => {
  const { app, chamadas } = createServicosCompra([pendente]);
  await app.request(DECISAO, enviar('usu-ana', { decisao: 'recusar' }));
  assert.deepEqual(await readErro(await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }))), [409, 'ja_recusada']);
  assert.ok(!listOperacoes(chamadas).includes('resumeCompra'));

  const aprovada = createServicosCompra([pendente]);
  await aprovada.app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.deepEqual(await readErro(await aprovada.app.request(DECISAO, enviar('usu-ana', { decisao: 'recusar' }))), [409, 'ja_aprovada']);
});

test('se a compra falhar depois da aprovação, aprovar de novo só refaz a retomada', async () => {
  let tentativas = 0;
  const { app, chamadas, aprovacoes } = createServicosCompra([pendente], {
    retomada: async () => {
      tentativas += 1;
      return tentativas === 1 ? falhou : { ...falhou, estado: 'confirmada', atualizadoEm: '2026-12-29T12:12:00Z' };
    },
  });
  const primeira = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.deepEqual(await primeira.json(), { estado: 'aprovada', compra: 'nao_concluida', agenteAvisado: true });
  assert.equal((await readLista(app))[0]?.acao, 'concluir');
  const segunda = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.equal(((await segunda.json()) as { compra: string }).compra, 'concluida');
  assert.equal(aprovacoes.length, 1);
  const eventos = chamadas
    .filter(({ operacao }) => operacao === 'continueChamado')
    .map(({ pedido }) => (pedido as { dados: { eventoId: string } }).dados.eventoId);
  assert.equal(new Set(eventos).size, 2);
});

test('retomada sem resposta não diz que falhou, e o agente é avisado mesmo assim', async () => {
  const { app, chamadas } = createServicosCompra([pendente], { retomada: () => Promise.reject(new Error('fora do ar')) });
  const resposta = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.deepEqual(await resposta.json(), { estado: 'aprovada', compra: 'indisponivel', agenteAvisado: true });
  assert.ok(listOperacoes(chamadas).includes('continueChamado'));
});

test('agente fora do ar não desfaz a aprovação, e a tela fica sabendo', async () => {
  const { app } = createServicosCompra([pendente], { agente: () => Promise.reject(new Error('fora do ar')) });
  const resposta = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.deepEqual(await resposta.json(), { estado: 'aprovada', compra: 'concluida', agenteAvisado: false });
});

test('decidir depois do prazo responde 409 e não compra', async () => {
  const { app, chamadas } = createServicosCompra([pendente], { agora: DEPOIS });
  assert.deepEqual(await readErro(await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }))), [409, 'aprovacao_vencida']);
  assert.deepEqual(listOperacoes(chamadas), ['decideAprovacao']);
});

test('recusar aceita motivo opcional e avisa o agente', async () => {
  const { app, chamadas, aprovacoes } = createServicosCompra([pendente]);
  await app.request(DECISAO, enviar('usu-ana', { decisao: 'recusar', motivoRecusa: '  Vamos usar o estoque  ' }));
  assert.equal(aprovacoes[0]?.motivoRecusa, 'Vamos usar o estoque');
  const aviso = chamadas.at(-1)?.pedido as { dados: { motivo: string } };
  assert.ok(isValido('chamada-agente', aviso));
  assert.equal(aviso.dados.motivo, 'aprovacao_recusada');
});

test('pedido de decisão malformado é recusado', async () => {
  for (const corpo of [
    {},
    { decisao: 'pagar' },
    { decisao: 'recusar', motivoRecusa: 3 },
    { decisao: 'recusar', motivoRecusa: 'a'.repeat(301) },
  ]) {
    const { app, chamadas } = createServicosCompra([pendente]);
    assert.deepEqual(await readErro(await app.request(DECISAO, enviar('usu-ana', corpo))), [400, 'pedido_invalido']);
    assert.deepEqual(chamadas, []);
  }
});

test('só administrador decide e reabre', async () => {
  const { app, chamadas } = createServicosCompra([pendente]);
  for (const usuario of ['usu-bia', 'usu-dev']) {
    for (const rota of [DECISAO, '/aprovacoes/apr-0001/reabrir']) {
      assert.deepEqual(await readErro(await app.request(rota, enviar(usuario, { decisao: 'aprovar' }))), [403, 'sem_permissao']);
    }
  }
  assert.deepEqual(chamadas, []);
});

test('aprovação de outra empresa não aparece nem pode ser decidida', async () => {
  const { app, chamadas } = createServicosCompra([pendente]);
  const resposta = await app.request('/aprovacoes', loginComo('usu-caio', 'emp-outra'));
  assert.deepEqual(((await resposta.json()) as { aprovacoes: unknown[] }).aprovacoes, []);
  for (const rota of [DECISAO, '/aprovacoes/apr-0001/reabrir', '/aprovacoes/apr-0001/pedir-de-novo']) {
    assert.deepEqual(await readErro(await app.request(rota, enviar('usu-caio', { decisao: 'aprovar' }, 'emp-outra'))), [
      404,
      'nao_encontrado',
    ]);
  }
  assert.deepEqual(chamadas, []);
});

test('conta comum pede de novo uma aprovação vencida, sem aprovar nada', async () => {
  const { app, chamadas } = createServicosCompra([vencida]);
  const resposta = await app.request('/aprovacoes/apr-0001/pedir-de-novo', enviar('usu-bia'));
  assert.equal(resposta.status, 202);
  assert.deepEqual(listOperacoes(chamadas), ['continueChamado']);
  assert.ok(isValido('chamada-agente', chamadas[0]?.pedido));
});

test('a recusada não pode ser pedida de novo, e a pendente não pode ser reaberta', async () => {
  const daRecusada = createServicosCompra([recusada]);
  const pedido = await daRecusada.app.request('/aprovacoes/apr-0001/pedir-de-novo', enviar('usu-bia'));
  assert.deepEqual(await readErro(pedido), [409, 'acao_indisponivel']);
  const daPendente = createServicosCompra([pendente]);
  const reabertura = await daPendente.app.request('/aprovacoes/apr-0001/reabrir', enviar('usu-ana'));
  assert.deepEqual(await readErro(reabertura), [409, 'acao_indisponivel']);
  assert.deepEqual([...daRecusada.chamadas, ...daPendente.chamadas], []);
});

test('administrador reabre a recusada, e repetir depois de uma falha avisa o agente', async () => {
  let fora = true;
  const { app, chamadas, aprovacoes } = createServicosCompra([recusada], {
    agente: async () => {
      if (fora) throw new Error('fora do ar');
    },
  });
  assert.deepEqual(await readErro(await app.request('/aprovacoes/apr-0001/reabrir', enviar('usu-ana'))), [503, 'servico_indisponivel']);
  fora = false;
  assert.equal((await app.request('/aprovacoes/apr-0001/reabrir', enviar('usu-ana'))).status, 202);
  assert.equal(aprovacoes[0]?.estado, 'recusada');
  assert.ok(isValido('pedido-reabertura', chamadas[0]?.pedido) && isValido('chamada-agente', chamadas.at(-1)?.pedido));
});

test('mandatos fora do ar responde 503, sem decidir', async () => {
  const servicos = createServicosCompra([pendente]);
  servicos.dependencias.mandatos.listAprovacoes = () => Promise.reject(new Error('fora do ar'));
  assert.deepEqual(await readErro(await servicos.app.request('/aprovacoes', loginComo('usu-ana'))), [503, 'servico_indisponivel']);
  assert.deepEqual(await readErro(await servicos.app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }))), [
    503,
    'servico_indisponivel',
  ]);
  assert.deepEqual(servicos.chamadas, []);
});

test('aviso que se perdeu pode ser repetido depois de outra leitura, com o mesmo evento', async () => {
  for (const [decisao, compra] of [
    ['aprovar', 'concluida'],
    ['recusar', null],
  ] as const) {
    let fora = true;
    const { app, chamadas } = createServicosCompra([pendente], {
      agente: async () => {
        if (fora) throw new Error('fora do ar');
      },
    });
    const primeira = await app.request(DECISAO, enviar('usu-ana', { decisao }));
    assert.equal(((await primeira.json()) as { agenteAvisado: boolean }).agenteAvisado, false);
    const [aprovacao] = await readLista(app);
    assert.deepEqual([aprovacao?.compra, aprovacao?.decisaoRepetivel], [compra, decisao]);
    fora = false;
    const segunda = await app.request(DECISAO, enviar('usu-ana', { decisao: aprovacao?.decisaoRepetivel }));
    assert.equal(((await segunda.json()) as { agenteAvisado: boolean }).agenteAvisado, true);
    const avisos = chamadas.filter(({ operacao }) => operacao === 'continueChamado').map(({ pedido }) => pedido);
    assert.equal(avisos.length, 3);
    assert.deepEqual(avisos[0], avisos[2]);
  }
});

test('o agente que recebeu o aviso não recebe outro', async () => {
  const { app, chamadas } = createServicosCompra([pendente]);
  await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.equal(chamadas.filter(({ operacao }) => operacao === 'continueChamado').length, 1);
});

test('compra reaberta não aceita a decisão de uma tela antiga', async () => {
  const reaberta = { ...recusada, reabertaEm: '2026-12-29T12:05:00Z' };
  const { app, chamadas } = createServicosCompra([reaberta]);
  for (const decisao of ['recusar', 'aprovar']) {
    assert.deepEqual(await readErro(await app.request(DECISAO, enviar('usu-ana', { decisao }))), [409, 'acao_indisponivel']);
  }
  assert.ok(!listOperacoes(chamadas).includes('continueChamado'));
  assert.equal((await readLista(app))[0]?.decisaoRepetivel, null);
});

test('reaberta que já foi comprada não pode ser reaberta de novo', async () => {
  const reaberta = { ...recusada, reabertaEm: '2026-12-29T12:05:00Z' };
  const { app } = createServicosCompra([reaberta], { compras: conferindo });
  const [aprovacao] = await readLista(app);
  assert.deepEqual([aprovacao?.compra, aprovacao?.acao], ['conferindo', 'nenhuma']);
});

test('aprovação substituída não pode ser decidida', async () => {
  const nova = { ...pendente, aprovacaoId: 'apr-0002', criadaEm: '2026-12-29T12:05:00Z' };
  const { app, chamadas } = createServicosCompra([pendente, nova]);
  assert.deepEqual(await readErro(await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }))), [409, 'aprovacao_substituida']);
  assert.deepEqual(chamadas, []);
});

test('resposta de mandatos sobre outra aprovação ou ainda pendente não retoma a compra', async () => {
  for (const resposta of [
    { ...pendente, estado: 'aprovada', aprovacaoId: 'apr-0009' },
    { ...pendente, estado: 'aprovada', empresaId: 'emp-outra' },
    pendente,
  ]) {
    const servicos = createServicosCompra([pendente]);
    servicos.dependencias.mandatos.decideAprovacao = async () => resposta;
    assert.deepEqual(await readErro(await servicos.app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }))), [
      503,
      'servico_indisponivel',
    ]);
    assert.deepEqual(servicos.chamadas, []);
  }
});

test('retomada de outra compra não conta como concluída, e recusa sem chave conta como falha', async () => {
  const semChave = { ...falhou };
  delete semChave.chaveCompra;
  for (const [resposta, compra] of [
    [{ ...falhou, estado: 'confirmada', chaveCompra: 'cha-0009:peca' }, 'indisponivel'],
    [semChave, 'nao_concluida'],
  ] as const) {
    const { app } = createServicosCompra([pendente], { retomada: async () => resposta });
    const resultado = await app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
    assert.equal(((await resultado.json()) as { compra: string }).compra, compra);
  }
});

test('pedir de novo espera quando não dá para saber se a compra foi paga', async () => {
  const servicos = createServicosCompra([usada], { agora: DEPOIS });
  servicos.dependencias.pagamentos.listCompras = () => Promise.reject(new Error('fora do ar'));
  const resposta = await servicos.app.request('/aprovacoes/apr-0001/pedir-de-novo', enviar('usu-bia'));
  assert.deepEqual(await readErro(resposta), [503, 'servico_indisponivel']);
  assert.deepEqual(servicos.chamadas, []);
});

test('a retomada usa o prazo maior', async () => {
  const servicos = createServicosCompra([pendente], {
    retomada: () => new Promise((resolve) => setTimeout(() => resolve({ ...falhou, estado: 'confirmada' }), 60)),
  });
  servicos.dependencias.prazoServicoMs = 20;
  const resposta = await servicos.app.request(DECISAO, enviar('usu-ana', { decisao: 'aprovar' }));
  assert.equal(((await resposta.json()) as { compra: string }).compra, 'concluida');
});

test('reabertura que mandatos não confirmou não avisa o agente', async () => {
  const servicos = createServicosCompra([recusada]);
  servicos.dependencias.mandatos.reopenAprovacao = async () => recusada;
  const resposta = await servicos.app.request('/aprovacoes/apr-0001/reabrir', enviar('usu-ana'));
  assert.deepEqual(await readErro(resposta), [503, 'servico_indisponivel']);
  assert.deepEqual(servicos.chamadas, []);
});
