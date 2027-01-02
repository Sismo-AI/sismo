import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dependencias } from '../../src/tipos.ts';
import { evento, normalizacao } from '../chamados/create-eventos.ts';
import { createDependencias, enviar, loginComo, maquina } from '../create-dependencias.ts';
import { createValidador, readContrato } from '../load-contratos.ts';

const CENARIO = '/demonstracao/cenario';
const COMANDO = '/demonstracao/maquina';
const isValido = createValidador();
const readErro = async (resposta: Response) => [resposta.status, ((await resposta.json()) as { erro: string }).erro];

const createComResposta = (resposta: unknown, mudancas: Partial<Dependencias> = {}) => {
  const base = createDependencias().dependencias;
  return createDependencias({ sensor: { ...base.sensor, runComando: async () => resposta }, ...mudancas });
};

test('o desenvolvedor vê em qual máquina a demonstração age', async () => {
  const resposta = await createDependencias().app.request('/demonstracao', loginComo('usu-dev'));
  assert.deepEqual([resposta.status, await resposta.json()], [200, { maquinaNome: 'Motor M-204' }]);
});

test('administrador e conta comum não usam nenhuma rota, e nada é chamado', async () => {
  const { app, chamadas } = createDependencias();
  for (const usuario of ['usu-ana', 'usu-bia']) {
    assert.deepEqual(await readErro(await app.request('/demonstracao', loginComo(usuario))), [403, 'so_desenvolvedor']);
    assert.deepEqual(await readErro(await app.request(CENARIO, enviar(usuario, { cenario: 'compra_bloqueada' }))), [
      403,
      'so_desenvolvedor',
    ]);
    assert.deepEqual(await readErro(await app.request(COMANDO, enviar(usuario, { acao: 'simular_falha' }))), [403, 'so_desenvolvedor']);
  }
  assert.deepEqual(chamadas, []);
});

test('com a demonstração desligada ou a máquina em outra empresa, nem o desenvolvedor usa', async () => {
  for (const demonstracao of [null, { maquinaId: 'maq-outra' }]) {
    const { app, chamadas } = createDependencias({ demonstracao });
    assert.deepEqual(await readErro(await app.request('/demonstracao', loginComo('usu-dev'))), [404, 'nao_encontrado']);
    assert.deepEqual(await readErro(await app.request(CENARIO, enviar('usu-dev', { cenario: 'compra_bloqueada' }))), [
      404,
      'nao_encontrado',
    ]);
    assert.deepEqual(await readErro(await app.request(COMANDO, enviar('usu-dev', { acao: 'normalizar' }))), [404, 'nao_encontrado']);
    assert.deepEqual(chamadas, []);
  }
});

test('trocar o cenário chama só o vendedor, no formato do contrato', async () => {
  const { app, chamadas } = createDependencias();
  const resposta = await app.request(CENARIO, enviar('usu-dev', { cenario: 'compra_bloqueada' }));
  assert.deepEqual([resposta.status, await resposta.json()], [200, { cenario: 'compra_bloqueada' }]);
  assert.deepEqual(chamadas, [{ operacao: 'changeCenario', pedido: { cenario: 'compra_bloqueada' } }]);
  assert.ok(isValido('cenario-demonstracao', chamadas[0]?.pedido));
});

test('simular a falha chama só o sensor, com a empresa do token e a máquina da configuração', async () => {
  const { app, chamadas } = createDependencias();
  const resposta = await app.request(COMANDO, enviar('usu-dev', { acao: 'simular_falha' }));
  assert.deepEqual([resposta.status, await resposta.json()], [200, { resultado: 'alerta_enviado', chamadoId: 'cha-0001' }]);
  assert.deepEqual(chamadas, [{ operacao: 'runComando', pedido: { ...maquina, acao: 'simular_falha' } }]);
  assert.ok(isValido('comando-sensor', chamadas[0]?.pedido));
});

const normalizar = async (resultado: string, eventos: unknown, mudancas: Partial<Dependencias> = {}) => {
  const servicos = createComResposta({ resultado }, { historico: { listEventos: async () => eventos }, ...mudancas });
  const resposta = await servicos.app.request(COMANDO, enviar('usu-dev', { acao: 'normalizar' }));
  const avisos = servicos.chamadas.filter(({ operacao }) => operacao === 'continueChamado').map(({ pedido }) => pedido);
  return { corpo: await resposta.json(), avisos };
};
const readChamadosAvisados = (avisos: unknown[]) => avisos.map((aviso) => (aviso as { dados: { chamadoId: string } }).dados.chamadoId);

test('depois de normalizar, o agente recebe o aviso de cada chamado aberto da máquina, no formato do contrato', async () => {
  const outro = evento('alerta', '2026-12-29T13:00:00.000Z', { chamadoId: 'cha-0002' });
  const deOutraMaquina = evento('alerta', '2026-12-29T13:00:00.000Z', { chamadoId: 'cha-0003', maquinaId: 'maq-b110' });
  const { corpo, avisos } = await normalizar('normalizada', [evento('alerta'), outro, deOutraMaquina]);
  assert.deepEqual(corpo, { resultado: 'normalizada', agenteAvisado: true });
  assert.deepEqual(readChamadosAvisados(avisos), ['cha-0002', 'cha-0001']);
  assert.ok(avisos.every((aviso) => isValido('chamada-agente', aviso)));
});

test('os chamados são lidos antes do comando, porque depois dele o sensor pode já ter registrado a volta ao normal', async () => {
  const ordem: string[] = [];
  const base = createDependencias().dependencias;
  await normalizar('normalizada', [], {
    historico: { listEventos: async () => (ordem.push('historico'), []) },
    sensor: { ...base.sensor, runComando: async () => (ordem.push('sensor'), { resultado: 'normalizada' }) },
  });
  assert.deepEqual(ordem, ['historico', 'sensor']);
});

test('repetir com a máquina já normal avisa de novo, mesmo com o chamado já encerrado no histórico', async () => {
  const eventos = [evento('alerta'), normalizacao];
  assert.deepEqual(readChamadosAvisados((await normalizar('ja_normal', eventos)).avisos), ['cha-0001']);
  assert.deepEqual((await normalizar('normalizada', eventos)).avisos, []);
});

test('sem chamado na máquina, não há aviso a mandar', async () => {
  assert.deepEqual(await normalizar('ja_normal', []), { corpo: { resultado: 'ja_normal', agenteAvisado: null }, avisos: [] });
});

test('agente ou histórico fora do ar não escondem que a máquina normalizou, e a tela sabe que faltou avisar', async () => {
  const foraDoAr = () => Promise.reject(new Error('fora do ar'));
  for (const mudancas of [{ agente: { continueChamado: foraDoAr } }, { historico: { listEventos: foraDoAr } }]) {
    const { corpo } = await normalizar('normalizada', [evento('alerta')], mudancas);
    assert.deepEqual(corpo, { resultado: 'normalizada', agenteAvisado: false });
  }
});

test('a tela não escolhe máquina, limite nem ação fora da lista', async () => {
  const { app, chamadas } = createDependencias();
  const pedidos: [string, unknown][] = [
    [CENARIO, readContrato('exemplos/cenario-demonstracao/invalido-muda-o-limite.json')],
    [CENARIO, readContrato('exemplos/cenario-demonstracao/invalido-desconhecido.json')],
    [CENARIO, null],
    [COMANDO, { acao: 'comprar' }],
    [COMANDO, { acao: 'simular_falha', maquinaId: 'maq-outra' }],
  ];
  for (const [rota, corpo] of pedidos) {
    assert.deepEqual(await readErro(await app.request(rota, enviar('usu-dev', corpo))), [400, 'pedido_invalido']);
  }
  assert.deepEqual(chamadas, []);
});

test('falha no aviso ao agente e comando ao mesmo tempo não aparecem como sucesso', async () => {
  for (const erro of ['envio_falhou', 'estado_mudou']) {
    const { app } = createComResposta({ erro });
    assert.deepEqual(await readErro(await app.request(COMANDO, enviar('usu-dev', { acao: 'simular_falha' }))), [409, erro]);
  }
});

test('recusa do sensor aponta para a configuração, sem prometer que repetir resolve', async () => {
  for (const erro of ['maquina_desconhecida', 'pedido_invalido']) {
    const { app } = createComResposta({ erro });
    assert.deepEqual(await readErro(await app.request(COMANDO, enviar('usu-dev', { acao: 'normalizar' }))), [409, 'comando_recusado']);
  }
});

test('resposta que não combina com o pedido vira serviço indisponível', async () => {
  for (const resposta of [null, { resultado: 'normalizada' }, { resultado: 'alerta_enviado' }, { erro: 'outro' }]) {
    const { app } = createComResposta(resposta);
    const recusa = await app.request(COMANDO, enviar('usu-dev', { acao: 'simular_falha' }));
    assert.deepEqual(await readErro(recusa), [503, 'servico_indisponivel']);
  }
  const { app } = createDependencias();
  const outroCenario = await app.request(CENARIO, enviar('usu-dev', { cenario: 'reparo_concluido' }));
  assert.deepEqual(await readErro(outroCenario), [503, 'servico_indisponivel']);
});
