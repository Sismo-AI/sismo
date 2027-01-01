import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MaquinaPainel, Painel } from '../src/read-painel.ts';
import { createDependencias, exemplo, loginComo, maquina, maquinaDeOutraEmpresa, MAQUINAS, segundaMaquina } from './create-dependencias.ts';
import { createValidador } from './load-contratos.ts';

const isValido = createValidador();

const readMaquinas = async (resposta: Response | Promise<Response>): Promise<MaquinaPainel[]> =>
  ((await (await resposta).json()) as Painel).maquinas;

const readLeitura = async (resposta: Response | Promise<Response>) => (await readMaquinas(resposta))[0]?.leitura;

test('o painel mostra a leitura da máquina da empresa, no formato do contrato', async () => {
  const { app } = createDependencias();
  const resposta = await app.request('/painel', loginComo('usu-bia'));
  assert.equal(resposta.status, 200);
  const maquinas = await readMaquinas(resposta);
  assert.deepEqual(
    maquinas.map(({ maquinaId, nome }) => [maquinaId, nome]),
    [['maq-m204', 'Motor M-204']],
  );
  const leitura = maquinas[0]?.leitura;
  assert.ok(leitura?.estado === 'disponivel' && isValido('leitura', leitura.dados));
});

test('cada empresa vê só as próprias máquinas, mesmo enviando outra empresa', async () => {
  const { app, pedidos } = createDependencias();
  const tentativa = `/painel?empresaId=${maquinaDeOutraEmpresa.empresaId}&maquinaId=${maquinaDeOutraEmpresa.maquinaId}`;
  const daAna = await readMaquinas(app.request(tentativa, loginComo('usu-ana')));
  const doCaio = await readMaquinas(app.request('/painel', loginComo('usu-caio', 'emp-outra')));
  assert.deepEqual(
    [daAna, doCaio].map((maquinas) => maquinas.map(({ maquinaId }) => maquinaId)),
    [['maq-m204'], ['maq-outra']],
  );
  assert.deepEqual(pedidos, [maquina, maquinaDeOutraEmpresa]);
});

test('com várias máquinas, o sensor de uma fora do ar não esconde as outras', async () => {
  const { app, registros } = createDependencias({
    maquinas: [...MAQUINAS, { ...segundaMaquina, nome: 'Bomba B-110' }],
    sensor: {
      readLeitura: async (pedido) => {
        if (pedido.maquinaId === maquina.maquinaId) throw new Error('fora do ar');
        return { ...exemplo, ...pedido };
      },
    },
  });
  assert.deepEqual(await readMaquinas(app.request('/painel', loginComo('usu-ana'))), [
    { maquinaId: 'maq-m204', nome: 'Motor M-204', leitura: { estado: 'indisponivel' } },
    { maquinaId: 'maq-b110', nome: 'Bomba B-110', leitura: { estado: 'disponivel', dados: { ...exemplo, ...segundaMaquina } } },
  ]);
  assert.deepEqual(
    registros.map(({ maquinaId }) => maquinaId),
    ['maq-m204'],
  );
});

test('empresa sem máquina recebe a lista vazia', async () => {
  const resposta = await createDependencias().app.request('/painel', loginComo('usu-eva', 'emp-sem-maquina'));
  assert.equal(resposta.status, 200);
  assert.deepEqual(await resposta.json(), { maquinas: [] });
});

test('com o sensor fora do ar, só a parte dele fica indisponível e o detalhe não chega à tela', async () => {
  const { app, registros } = createDependencias({ sensor: { readLeitura: () => Promise.reject(new Error('detalhe interno')) } });
  const resposta = await app.request('/painel', loginComo('usu-ana'));
  assert.equal(resposta.status, 200);
  assert.deepEqual(await readLeitura(resposta), { estado: 'indisponivel' });
  assert.deepEqual(registros, [{ evento: 'servico_indisponivel', servicoChamado: 'sensor', maquinaId: 'maq-m204', tipo: 'Error' }]);
});

test('com o sensor sem responder, o painel não fica esperando', async () => {
  const { app, registros } = createDependencias({ sensor: { readLeitura: () => new Promise(() => {}) }, prazoServicoMs: 20 });
  const leitura = await readLeitura(app.request('/painel', loginComo('usu-ana')));
  assert.deepEqual(leitura, { estado: 'indisponivel' });
  assert.equal(registros[0]?.tipo, 'PrazoEsgotado');
});

test('campo que não está no contrato não chega à tela', async () => {
  const resposta = { ...exemplo, interno: 'não sai daqui', medida: { ...exemplo.medida, interno: 'nem isto' } };
  const { app } = createDependencias({ sensor: { readLeitura: async () => resposta } });
  const leitura = await readLeitura(app.request('/painel', loginComo('usu-ana')));
  assert.deepEqual(leitura, { estado: 'disponivel', dados: exemplo });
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
    const leitura = await readLeitura(app.request('/painel', loginComo('usu-ana')));
    assert.deepEqual(leitura, { estado: 'indisponivel' });
    assert.equal(registros[0]?.evento, 'resposta_inesperada');
  });
}
