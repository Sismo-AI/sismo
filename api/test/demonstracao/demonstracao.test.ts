import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Dependencias } from '../../src/tipos.ts';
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

test('normalizar devolve o resultado do sensor', async () => {
  const { app } = createComResposta(readContrato('exemplos/resultado-comando/valido-normalizada.json'));
  const resposta = await app.request(COMANDO, enviar('usu-dev', { acao: 'normalizar' }));
  assert.deepEqual(await resposta.json(), { resultado: 'normalizada' });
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

test('resposta que não combina com o pedido vira serviço indisponível', async () => {
  for (const resposta of [null, { resultado: 'normalizada' }, { resultado: 'alerta_enviado' }, { erro: 'maquina_desconhecida' }]) {
    const { app } = createComResposta(resposta);
    const recusa = await app.request(COMANDO, enviar('usu-dev', { acao: 'simular_falha' }));
    assert.deepEqual(await readErro(recusa), [503, 'servico_indisponivel']);
  }
  const { app } = createDependencias();
  const outroCenario = await app.request(CENARIO, enviar('usu-dev', { cenario: 'reparo_concluido' }));
  assert.deepEqual(await readErro(outroCenario), [503, 'servico_indisponivel']);
});
