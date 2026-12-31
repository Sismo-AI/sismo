import assert from 'node:assert/strict';
import { test } from 'node:test';
import { processComando } from '../src/process-comando.ts';
import { readMedida } from '../src/read-medida.ts';
import { createDependencias, maquina } from './create-dependencias.ts';
import { createValidador, listExemplos } from './load-contratos.ts';

const isValido = createValidador();
const simular = { ...maquina, acao: 'simular_falha' };
const normalizar = { ...maquina, acao: 'normalizar' };

test('simular falha envia um alerta no formato do contrato e guarda o envio', async () => {
  const { dependencias, enviados, getEstado } = createDependencias();
  assert.deepEqual(await processComando(simular, dependencias), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' });
  assert.equal(enviados.length, 1);
  assert.ok(isValido('alerta', enviados[0]));
  assert.deepEqual(getEstado(), { situacao: 'falha', alerta: enviados[0], alertaEnviado: true });
});

test('repetir simular falha não envia outro alerta', async () => {
  const { dependencias, enviados } = createDependencias();
  await processComando(simular, dependencias);
  assert.deepEqual(await processComando(simular, dependencias), { resultado: 'alerta_ja_enviado', chamadoId: 'cha-0001' });
  assert.equal(enviados.length, 1);
});

test('dois cliques ao mesmo tempo abrem um só chamado', async () => {
  const { dependencias, enviados } = createDependencias();
  const resultados = await Promise.all([processComando(simular, dependencias), processComando(simular, dependencias)]);
  for (const resultado of resultados) assert.equal('chamadoId' in resultado && resultado.chamadoId, 'cha-0001');
  assert.deepEqual([...new Set(enviados.map((alerta) => alerta.chamadoId))], ['cha-0001']);
});

test('se a fila falhar, repetir envia o mesmo alerta', async () => {
  const { dependencias, enviados, getEstado } = createDependencias();
  const comFalha = { ...dependencias, fila: { sendAlerta: async () => false } };
  assert.deepEqual(await processComando(simular, comFalha), { erro: 'envio_falhou' });
  const pendente = getEstado();
  assert.ok(pendente.situacao === 'falha' && !pendente.alertaEnviado);
  assert.deepEqual(await processComando(simular, dependencias), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' });
  assert.deepEqual(enviados, [pendente.alerta]);
});

test('normalizar descarta e registra o alerta que não foi enviado', async () => {
  const { dependencias, enviados, registros } = createDependencias();
  await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
  assert.deepEqual(await processComando(normalizar, dependencias), { resultado: 'normalizada' });
  assert.equal(enviados.length, 0);
  assert.equal(registros.find((registro) => registro.evento === 'alerta_descartado')?.chamadoId, 'cha-0001');
});

test('normalizar depois do envio não registra descarte e libera uma nova falha', async () => {
  const { dependencias, enviados, registros } = createDependencias();
  await processComando(simular, dependencias);
  assert.deepEqual(await processComando(normalizar, dependencias), { resultado: 'normalizada' });
  assert.ok(!registros.some((registro) => registro.evento === 'alerta_descartado'));
  assert.deepEqual(await processComando(simular, dependencias), { resultado: 'alerta_enviado', chamadoId: 'cha-0002' });
  assert.equal(enviados.length, 2);
});

test('repetir normalizar não causa erro, nem com dois cliques ao mesmo tempo', async () => {
  const { dependencias } = createDependencias();
  assert.deepEqual(await processComando(normalizar, dependencias), { resultado: 'ja_normal' });
  await processComando(simular, dependencias);
  assert.deepEqual(await Promise.all([processComando(normalizar, dependencias), processComando(normalizar, dependencias)]), [
    { resultado: 'normalizada' },
    { resultado: 'ja_normal' },
  ]);
});

test('o fim atrasado de um envio antigo não confirma o alerta de uma falha mais nova', async () => {
  const { dependencias, registros, getEstado } = createDependencias();
  const comEnvioLento = {
    ...dependencias,
    fila: {
      async sendAlerta() {
        await processComando(normalizar, dependencias);
        await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
        return true;
      },
    },
  };
  assert.deepEqual(await processComando(simular, comEnvioLento), { erro: 'estado_mudou' });
  assert.ok(registros.some((registro) => registro.evento === 'alerta_enviado_apos_normalizar'));
  const estado = getEstado();
  assert.ok(estado.situacao === 'falha');
  assert.equal(estado.alerta.chamadoId, 'cha-0002');
  assert.equal(estado.alertaEnviado, false);
});

test('se o banco falhar depois do envio, o resultado diz que o alerta saiu, e repetir envia o mesmo', async () => {
  const { dependencias, enviados, registros } = createDependencias();
  const semConfirmacao = {
    ...dependencias,
    repositorio: { ...dependencias.repositorio, confirmEnvio: () => Promise.reject(new Error('banco fora do ar')) },
  };
  assert.deepEqual(await processComando(simular, semConfirmacao), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' });
  assert.ok(registros.some((registro) => registro.evento === 'confirmacao_do_envio_falhou'));
  await processComando(simular, dependencias);
  assert.deepEqual(enviados[1], enviados[0]);
});

test('normalizar avisa quando outra falha abriu no meio', async () => {
  const { dependencias, getEstado } = createDependencias();
  await processComando(simular, dependencias);
  const comTroca = {
    ...dependencias,
    repositorio: {
      ...dependencias.repositorio,
      async closeFalha() {
        await processComando(normalizar, dependencias);
        await processComando(simular, dependencias);
        return null;
      },
    },
  };
  assert.deepEqual(await processComando(normalizar, comTroca), { erro: 'estado_mudou' });
  assert.equal(getEstado().situacao, 'falha');
});

const recusados = [
  { nome: 'máquina de outra empresa', pedido: { ...simular, empresaId: 'emp-outra' }, erro: 'maquina_desconhecida' },
  { nome: 'máquina desconhecida', pedido: { ...simular, maquinaId: 'maq-outra' }, erro: 'maquina_desconhecida' },
  { nome: 'ação desconhecida', pedido: { ...simular, acao: 'explodir' }, erro: 'pedido_invalido' },
  { nome: 'campo a mais', pedido: { ...simular, valor: 9 }, erro: 'pedido_invalido' },
  { nome: 'campo a menos', pedido: maquina, erro: 'pedido_invalido' },
  { nome: 'pedido vazio', pedido: null, erro: 'pedido_invalido' },
];

for (const { nome, pedido, erro } of recusados) {
  test(`comando recusado, sem mudar o estado: ${nome}`, async () => {
    const { dependencias, enviados, getEstado } = createDependencias();
    assert.deepEqual(await processComando(pedido, dependencias), { erro });
    assert.deepEqual(getEstado(), { situacao: 'normal' });
    assert.equal(enviados.length, 0);
  });
}

test('os exemplos de comando do contrato são aceitos ou recusados como o contrato prevê', async () => {
  for (const { arquivo, dado } of listExemplos('comando-sensor')) {
    const resultado = await processComando(dado, createDependencias().dependencias);
    assert.equal('resultado' in resultado, arquivo.startsWith('valido-'), arquivo);
  }
});

test('a leitura segue o contrato e acompanha a máquina', async () => {
  const { dependencias } = createDependencias();
  const readValor = async () => {
    const leitura = await readMedida(maquina, dependencias);
    assert.ok(isValido('leitura', leitura));
    return 'medida' in leitura && leitura.medida.valor;
  };
  assert.equal(await readValor(), 2.1);
  await processComando(simular, dependencias);
  assert.equal(await readValor(), 7.8);
  await processComando(normalizar, dependencias);
  assert.equal(await readValor(), 2.1);
});

test('a leitura recusa pedido sem empresa, com comando ou de outra empresa', async () => {
  const { dependencias, getEstado } = createDependencias();
  assert.deepEqual(await readMedida({ maquinaId: maquina.maquinaId }, dependencias), { erro: 'pedido_invalido' });
  assert.deepEqual(await readMedida(simular, dependencias), { erro: 'pedido_invalido' });
  assert.deepEqual(await readMedida({ ...maquina, empresaId: 'emp-outra' }, dependencias), { erro: 'maquina_desconhecida' });
  assert.deepEqual(getEstado(), { situacao: 'normal' });
});
