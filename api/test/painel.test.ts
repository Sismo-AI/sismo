import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDependencias, loginComo, maquina, maquinaDeOutraEmpresa } from './create-dependencias.ts';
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

for (const [caso, resposta] of Object.entries({
  'um erro': { erro: 'maquina_desconhecida' },
  nada: undefined,
  'dados de outra empresa': { ...maquinaDeOutraEmpresa, medida: {} },
  'dados de outra máquina': { ...maquina, maquinaId: 'maq-outra', medida: {} },
})) {
  test(`se o sensor devolver ${caso}, a leitura não é mostrada`, async () => {
    const { app, registros } = createDependencias({ sensor: { readLeitura: async () => resposta } });
    const painel = await (await app.request('/painel', loginComo('usu-ana'))).json();
    assert.deepEqual(painel.leitura, { estado: 'indisponivel' });
    assert.equal(registros[0]?.evento, 'resposta_inesperada');
  });
}
