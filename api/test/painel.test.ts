import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDependencias, exemplo, loginComo, maquina, maquinaDeOutraEmpresa } from './create-dependencias.ts';
import { createValidador } from './load-contratos.ts';

const isValido = createValidador();

test('o painel mostra a leitura da máquina da empresa, no formato do contrato', async () => {
  const { app } = createDependencias();
  const resposta = await app.request('/painel', loginComo('usu-bia'));
  assert.equal(resposta.status, 200);
  const painel = await resposta.json();
  assert.equal(painel.maquinaId, maquina.maquinaId);
  assert.equal(painel.leitura.estado, 'disponivel');
  assert.ok(isValido('leitura', painel.leitura.dados));
});

test('cada empresa vê só a própria máquina, mesmo enviando outra empresa', async () => {
  const { app, pedidos } = createDependencias();
  const tentativa = `/painel?empresaId=${maquinaDeOutraEmpresa.empresaId}&maquinaId=${maquinaDeOutraEmpresa.maquinaId}`;
  assert.equal((await (await app.request(tentativa, loginComo('usu-ana'))).json()).maquinaId, 'maq-m204');
  assert.equal((await (await app.request('/painel', loginComo('usu-caio', 'emp-outra'))).json()).maquinaId, 'maq-outra');
  assert.deepEqual(pedidos, [maquina, maquinaDeOutraEmpresa]);
});

test('empresa sem máquina recebe 404', async () => {
  const resposta = await createDependencias().app.request('/painel', loginComo('usu-eva', 'emp-sem-maquina'));
  assert.equal(resposta.status, 404);
});

test('com o sensor fora do ar, só a parte dele fica indisponível', async () => {
  const { app, registros } = createDependencias({ sensor: { readLeitura: () => Promise.reject(new Error('detalhe interno')) } });
  const resposta = await app.request('/painel', loginComo('usu-ana'));
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), { maquinaId: 'maq-m204', leitura: { estado: 'indisponivel' } });
  assert.deepEqual(registros, [{ evento: 'servico_indisponivel', servicoChamado: 'sensor', tipo: 'Error' }]);
});

test('com o sensor sem responder, o painel não fica esperando', async () => {
  const { app, registros } = createDependencias({ sensor: { readLeitura: () => new Promise(() => {}) }, prazoServicoMs: 20 });
  const painel = await (await app.request('/painel', loginComo('usu-ana'))).json();
  assert.deepEqual(painel.leitura, { estado: 'indisponivel' });
  assert.equal(registros[0]?.tipo, 'PrazoEsgotado');
});

test('campo que não está no contrato não chega à tela', async () => {
  const resposta = { ...exemplo, interno: 'não sai daqui', medida: { ...exemplo.medida, interno: 'nem isto' } };
  const { app } = createDependencias({ sensor: { readLeitura: async () => resposta } });
  const painel = await (await app.request('/painel', loginComo('usu-ana'))).json();
  assert.deepEqual(painel.leitura.dados, exemplo);
});

for (const [caso, resposta] of Object.entries({
  'um erro': { erro: 'maquina_desconhecida' },
  nada: undefined,
  'dados de outra empresa': { ...exemplo, empresaId: 'emp-outra' },
  'dados de outra máquina': { ...exemplo, maquinaId: 'maq-outra' },
  'medida nula': { ...exemplo, medida: null },
  'medida vazia': { ...exemplo, medida: {} },
  'valor em texto': { ...exemplo, medida: { ...exemplo.medida, valor: 'alto' } },
  'valor negativo': { ...exemplo, medida: { ...exemplo.medida, valor: -1 } },
  'limite zero': { ...exemplo, medida: { ...exemplo.medida, limiteNormal: 0 } },
  'data inválida': { ...exemplo, medidoEm: 'ontem' },
  'sem dizer se está normal': { ...exemplo, normal: undefined },
})) {
  test(`se o sensor devolver ${caso}, a leitura não é mostrada`, async () => {
    const { app, registros } = createDependencias({ sensor: { readLeitura: async () => resposta } });
    const painel = await (await app.request('/painel', loginComo('usu-ana'))).json();
    assert.deepEqual(painel.leitura, { estado: 'indisponivel' });
    assert.equal(registros[0]?.evento, 'resposta_inesperada');
  });
}
