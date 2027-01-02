import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRAZO_ENVIO_MS, sendAvisos, TRAVA_MS } from '../../src/avisos/send-avisos.ts';
import { PRAZO_SERVICO_MS } from '../../src/configuracao.ts';
import { evento, normalizacao, readEvento } from '../chamados/create-eventos.ts';
import { AGORA, ORIGEM } from '../create-dependencias.ts';
import { createAvisosNaMemoria, createEventoDaTabela, createServicosAvisos } from './create-servicos-avisos.ts';

const TODOS = ['ana@exemplo.com', 'bia@exemplo.com', 'dev@exemplo.com'];
const SEM_FALHA = { batchItemFailures: [] };
const aprovacao = readEvento('aprovacao');
const foraDoAr = () => Promise.reject(new Error('endereço secreto ana@exemplo.com'));

const enviar = async (...eventos: object[]) => {
  const servicos = createServicosAvisos();
  const resultado = await sendAvisos(createEventoDaTabela(...eventos), servicos.dependencias);
  return { ...servicos, resultado, destinos: servicos.enviados.map(({ para }) => para) };
};

test('problema, pessoa necessária e resolvido vão para todas as contas da empresa, com o link do chamado', async () => {
  const casos: [object, string][] = [
    [evento('alerta'), 'Motor M-204: vibração acima do normal'],
    [readEvento('precisa-de-uma-pessoa'), 'Motor M-204: o agente precisa de uma pessoa'],
    [normalizacao, 'Motor M-204: a vibração voltou ao normal'],
  ];
  for (const [etapa, assunto] of casos) {
    const { destinos, enviados, resultado } = await enviar(etapa);
    assert.deepEqual([destinos, resultado], [TODOS, SEM_FALHA]);
    assert.equal(enviados[0]?.assunto, assunto);
    assert.ok(enviados[0]?.texto.includes(`${ORIGEM}/chamados/cha-0001\n`));
    assert.ok(enviados[0]?.html.includes(`href="${ORIGEM}/chamados/cha-0001"`));
  }
});

test('o pedido de aprovação vai só para administradores, com o valor e o link das aprovações', async () => {
  const { destinos, enviados } = await enviar(aprovacao);
  assert.deepEqual(destinos, ['ana@exemplo.com']);
  assert.match(enviados[0]?.assunto ?? '', /uma compra de R\$\s9\.000,00 espera sua aprovação/);
  assert.ok(enviados[0]?.texto.includes(`${ORIGEM}/aprovacoes\n`));
  assert.ok(enviados[0]?.texto.includes('29/12 às 09:03'));
});

test('as outras etapas, a aprovação já decidida e mudanças em etapas antigas não geram e-mail', async () => {
  const nomes = ['manual', 'decisao', 'pagamento', 'confirmacao', 'entrega', 'vendedor-fora-do-ar'];
  assert.deepEqual((await enviar(...nomes.map(readEvento), { ...aprovacao, estado: 'aprovada' })).destinos, []);
  const { dependencias, enviados } = createServicosAvisos();
  const [registro] = createEventoDaTabela(evento('alerta')).Records;
  for (const eventName of ['MODIFY', 'REMOVE']) await sendAvisos({ Records: [{ ...registro, eventName }] }, dependencias);
  assert.deepEqual(enviados, []);
});

test('nenhum texto do vendedor, do manual ou do chat entra no e-mail', async () => {
  const alheio = 'CLIQUE AQUI http://golpe.exemplo';
  const comTexto = { descricao: alheio, fornecedorId: 'forn-golpe', trechoManual: { documento: alheio, pagina: 1, texto: alheio } };
  const etapas = [evento('alerta'), aprovacao, readEvento('precisa-de-uma-pessoa'), normalizacao];
  const { enviados } = await enviar(...etapas.map((etapa) => ({ ...etapa, ...comTexto })));
  assert.equal(enviados.length, 10);
  assert.doesNotMatch(JSON.stringify(enviados), /golpe|CLIQUE/);
});

test('nome de máquina com sinais de HTML aparece como texto', async () => {
  const { dependencias, enviados } = createServicosAvisos();
  const maquinas = dependencias.maquinas.map((maquina) => ({ ...maquina, nome: '<b>Motor</b> & "cia"' }));
  await sendAvisos(createEventoDaTabela(evento('alerta')), { ...dependencias, maquinas });
  assert.ok(enviados[0]?.html.includes('&lt;b&gt;Motor&lt;/b&gt; &amp; &quot;cia&quot;'));
});

test('aviso já enviado não se repete, e pedido refeito gera outro', async () => {
  const { dependencias, enviados } = createServicosAvisos();
  const refeito = { ...aprovacao, eventoId: 'cha-0001:peca:aprovacao:pendente:apr-0002', aprovacaoId: 'apr-0002' };
  const mesmoPedido = { ...aprovacao, eventoId: 'cha-0001:peca:aprovacao:pendente:outra' };
  for (const etapa of [aprovacao, aprovacao, mesmoPedido]) await sendAvisos(createEventoDaTabela(etapa), dependencias);
  assert.equal(enviados.length, 1);
  await sendAvisos(createEventoDaTabela(refeito), dependencias);
  assert.equal(enviados.length, 2);
});

test('se um envio falhar, os outros continuam, e a nova tentativa só envia o que faltou', async () => {
  const { dependencias, enviados, registros } = createServicosAvisos();
  let falhas = 1;
  const correio = {
    sendEmail: async (email: Parameters<typeof dependencias.correio.sendEmail>[0]) => {
      if (email.para === 'bia@exemplo.com' && falhas-- > 0) return foraDoAr();
      return dependencias.correio.sendEmail(email);
    },
  };
  const lote = createEventoDaTabela(evento('alerta'), normalizacao);
  const primeira = await sendAvisos(lote, { ...dependencias, correio });
  assert.deepEqual(primeira, { batchItemFailures: [{ itemIdentifier: '1' }] });
  assert.equal(enviados.length, 5);
  assert.deepEqual(registros, [
    { evento: 'aviso_nao_enviado', momento: 'problema_encontrado', chamadoId: 'cha-0001', usuarioId: 'usu-bia', tipo: 'Error' },
  ]);
  assert.deepEqual(await sendAvisos(lote, { ...dependencias, correio }), SEM_FALHA);
  assert.deepEqual([enviados.length, enviados[5]?.para], [6, 'bia@exemplo.com']);
});

test('envio que parou no meio é retomado quando a trava vence, na mesma execução', async () => {
  const marcas = new Map(
    TODOS.map((email) => [
      `emp-alimentos-ficticia#usu-${email.split('@')[0]}#problema_encontrado#cha-0001:alerta:1`,
      { estado: 'enviando', prazoEm: '2026-12-29T12:10:20.000Z' },
    ]),
  );
  const { dependencias, enviados } = createServicosAvisos({ avisos: createAvisosNaMemoria(marcas) });
  assert.deepEqual(await sendAvisos(createEventoDaTabela(evento('alerta')), dependencias), SEM_FALHA);
  assert.equal(enviados.length, 3);
});

test('se outro processo continuar enviando, o registro volta para nova tentativa', async () => {
  const avisos = { ...createAvisosNaMemoria(), claimEnvio: async () => 'em_andamento' as const };
  const { dependencias, enviados, registros } = createServicosAvisos({ avisos });
  const resultado = await sendAvisos(createEventoDaTabela(aprovacao), dependencias);
  assert.deepEqual([resultado, enviados], [{ batchItemFailures: [{ itemIdentifier: '1' }] }, []]);
  assert.equal(registros[0]?.evento, 'aviso_em_andamento');
});

test('a trava gravada dura mais que a reserva, o envio e a marca juntos', async () => {
  const prazos: string[] = [];
  const memoria = createAvisosNaMemoria();
  const avisos: typeof memoria = {
    ...memoria,
    claimEnvio: (marca, agora) => (prazos.push(marca.prazoEm), memoria.claimEnvio(marca, agora)),
  };
  const { dependencias } = createServicosAvisos({ avisos });
  await sendAvisos(createEventoDaTabela(aprovacao), dependencias);
  assert.deepEqual(prazos, [new Date(AGORA.getTime() + TRAVA_MS).toISOString()]);
  assert.ok(TRAVA_MS >= 2 * PRAZO_SERVICO_MS + PRAZO_ENVIO_MS);
});

test('e-mail enviado não é repetido só porque a marca não foi gravada', async () => {
  const avisos = { ...createAvisosNaMemoria(), markEnviado: foraDoAr };
  const { dependencias, enviados, registros } = createServicosAvisos({ avisos });
  assert.deepEqual(await sendAvisos(createEventoDaTabela(evento('alerta')), dependencias), SEM_FALHA);
  assert.equal(enviados.length, 3);
  assert.equal(registros[0]?.evento, 'marca_nao_gravada');
});

test('sem a tabela de contas ou de avisos, o registro volta para nova tentativa', async () => {
  const semAvisos = { claimEnvio: foraDoAr, markEnviado: foraDoAr, markFalhou: foraDoAr };
  for (const mudancas of [{ contas: { listContas: foraDoAr } }, { avisos: semAvisos }]) {
    const { dependencias, enviados, registros } = createServicosAvisos(mudancas);
    const resultado = await sendAvisos(createEventoDaTabela(evento('alerta')), dependencias);
    assert.deepEqual([resultado, enviados], [{ batchItemFailures: [{ itemIdentifier: '1' }] }, []]);
    assert.doesNotMatch(JSON.stringify(registros), /ana@|secreto/);
  }
});

test('etapa fora do formato é registrada e não trava as próximas', async () => {
  const incompleta = { ...aprovacao, aprovacaoId: 'outro' };
  const semValor = { ...aprovacao, valorCentavos: 0 };
  const { destinos, registros, resultado } = await enviar({ etapa: 'alerta' }, incompleta, semValor, normalizacao);
  assert.deepEqual([destinos, resultado], [TODOS, SEM_FALHA]);
  assert.deepEqual(
    registros.map((registro) => [registro.evento, registro.sequencia]),
    [
      ['aviso_ignorado', '1'],
      ['aviso_ignorado', '2'],
      ['aviso_ignorado', '3'],
    ],
  );
});

test('empresa sem administrador fica registrada, e evento de outra origem é recusado', async () => {
  const { dependencias, registros } = createServicosAvisos({ contas: { listContas: async () => [] } });
  assert.deepEqual(await sendAvisos(createEventoDaTabela(aprovacao), dependencias), SEM_FALHA);
  assert.equal(registros[0]?.evento, 'aviso_sem_destino');
  await assert.rejects(sendAvisos({}, dependencias), /não veio do histórico/);
});

test('conta de outra empresa nunca recebe, mesmo que a consulta devolva', async () => {
  const { dependencias: base } = createServicosAvisos();
  const todas = [...(await base.contas.listContas('emp-outra')), ...(await base.contas.listContas('emp-alimentos-ficticia'))];
  const { dependencias, enviados } = createServicosAvisos({ contas: { listContas: async () => todas } });
  await sendAvisos(createEventoDaTabela(evento('alerta')), dependencias);
  assert.deepEqual(
    enviados.map(({ para }) => para),
    TODOS,
  );
});
