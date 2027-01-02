import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PRAZO_ENVIO_MS } from '../src/configuracao.ts';
import { processComando } from '../src/process-comando.ts';
import { readMedida } from '../src/read-medida.ts';
import { readUltimaHora } from '../src/read-ultima-hora.ts';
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
  assert.deepEqual(getEstado(), { situacao: 'falha', alerta: enviados[0], alertaEnviado: true, falhas: [] });
});

test('repetir simular falha não envia outro alerta', async () => {
  const { dependencias, enviados } = createDependencias();
  await processComando(simular, dependencias);
  assert.deepEqual(await processComando(simular, dependencias), { resultado: 'alerta_ja_enviado', chamadoId: 'cha-0001' });
  assert.equal(enviados.length, 1);
});

test('dois cliques ao mesmo tempo abrem um só chamado e enviam um só alerta', async () => {
  const { dependencias, enviados } = createDependencias();
  const resultados = await Promise.all([processComando(simular, dependencias), processComando(simular, dependencias)]);
  assert.deepEqual(resultados, [
    { resultado: 'alerta_enviado', chamadoId: 'cha-0001' },
    { resultado: 'alerta_ja_enviado', chamadoId: 'cha-0001' },
  ]);
  assert.equal(enviados.length, 1);
});

test('um clique durante o envio de outro não envia nada e avisa que o estado mudou', async () => {
  const { dependencias, enviados, registros } = createDependencias();
  const comCliqueNoEnvio = {
    ...dependencias,
    fila: {
      async sendAlerta(alerta: Parameters<typeof dependencias.fila.sendAlerta>[0]) {
        assert.deepEqual(await processComando(simular, dependencias), { erro: 'estado_mudou' });
        return dependencias.fila.sendAlerta(alerta);
      },
    },
  };
  assert.deepEqual(await processComando(simular, comCliqueNoEnvio), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' });
  assert.equal(enviados.length, 1);
  assert.ok(registros.some((registro) => registro.evento === 'envio_em_andamento'));
});

test('dois cliques ao mesmo tempo depois de uma falha da fila reenviam um só alerta', async () => {
  const { dependencias, enviados } = createDependencias();
  await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
  await Promise.all([processComando(simular, dependencias), processComando(simular, dependencias)]);
  assert.equal(enviados.length, 1);
});

test('envio interrompido pode ser retomado depois do prazo, com o mesmo alerta', async () => {
  const { dependencias, enviados, getEstado, advanceTempo } = createDependencias();
  const interrompido = { ...dependencias, fila: { sendAlerta: () => Promise.reject(new Error('Lambda interrompida')) } };
  await assert.rejects(processComando(simular, interrompido));
  advanceTempo(PRAZO_ENVIO_MS - 1);
  assert.deepEqual(await processComando(simular, dependencias), { erro: 'estado_mudou' });
  advanceTempo(1);
  assert.deepEqual(await processComando(simular, dependencias), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' });
  const estado = getEstado();
  assert.ok(estado.situacao === 'falha');
  assert.deepEqual(enviados, [estado.alerta]);
});

test('se a reserva não puder ser liberada, a resposta continua sendo a falha do envio', async () => {
  const { dependencias, registros } = createDependencias();
  const semLiberar = {
    ...dependencias,
    fila: { sendAlerta: async () => false },
    repositorio: { ...dependencias.repositorio, releaseEnvio: () => Promise.reject(new Error('banco fora do ar')) },
  };
  assert.deepEqual(await processComando(simular, semLiberar), { erro: 'envio_falhou' });
  assert.ok(registros.some((registro) => registro.evento === 'liberacao_do_envio_falhou'));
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

test('abrir e normalizar gravam uma etapa cada no histórico, no formato do contrato, e repetir não grava outra', async () => {
  const { dependencias, etapas, advanceTempo } = createDependencias();
  await processComando(simular, dependencias);
  await processComando(simular, dependencias);
  advanceTempo(1);
  await processComando(normalizar, dependencias);
  await processComando(normalizar, dependencias);
  const comum = { chamadoId: 'cha-0001', ...maquina, origem: 'sensor' };
  assert.deepEqual(etapas, [
    {
      ...comum,
      eventoId: 'cha-0001:alerta:1',
      etapa: 'alerta',
      instante: '2026-12-31T12:00:00.000Z',
      descricao: 'A vibração chegou a 7,8 mm/s. O limite normal é 4,5.',
    },
    {
      ...comum,
      eventoId: 'cha-0001:normalizacao:1',
      etapa: 'normalizacao',
      instante: '2026-12-31T12:00:00.001Z',
      descricao: 'A vibração voltou a 2,1 mm/s.',
    },
  ]);
  for (const etapa of etapas) assert.ok(isValido('evento-chamado', etapa));
});

test('dois cliques ao mesmo tempo gravam uma só etapa de cada', async () => {
  const { dependencias, etapas } = createDependencias();
  await Promise.all([processComando(simular, dependencias), processComando(simular, dependencias)]);
  await Promise.all([processComando(normalizar, dependencias), processComando(normalizar, dependencias)]);
  assert.deepEqual(
    etapas.map(({ etapa }) => etapa),
    ['alerta', 'normalizacao'],
  );
});

test('a etapa de normalização diz quando o envio do alerta não foi confirmado', async () => {
  const { dependencias, etapas } = createDependencias();
  await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
  await processComando(normalizar, dependencias);
  assert.equal(etapas[1]?.descricao, 'A vibração voltou a 2,1 mm/s. O envio do alerta ao agente não foi confirmado.');
  assert.ok(isValido('evento-chamado', etapas[1]));
});

test('se o envio terminar enquanto a máquina é normalizada, a etapa conta que o alerta saiu', async () => {
  const { dependencias, etapas, registros } = createDependencias();
  const { repositorio } = dependencias;
  await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
  const comEnvioNoMeio = {
    ...dependencias,
    repositorio: {
      ...repositorio,
      async closeFalha(...pedido: Parameters<typeof repositorio.closeFalha>) {
        await processComando(simular, dependencias);
        return repositorio.closeFalha(...pedido);
      },
    },
  };
  assert.deepEqual(await processComando(normalizar, comEnvioNoMeio), { resultado: 'normalizada' });
  assert.equal(etapas[1]?.descricao, 'A vibração voltou a 2,1 mm/s.');
  assert.ok(!registros.some((registro) => registro.evento === 'alerta_descartado'));
});

test('se a gravação do estado e da etapa falhar, nada é enviado e a falha sobe', async () => {
  const { dependencias, enviados, etapas, getEstado } = createDependencias();
  const falhar = () => Promise.reject(new Error('histórico fora do ar'));
  const semHistorico = { ...dependencias, repositorio: { ...dependencias.repositorio, openFalha: falhar, closeFalha: falhar } };
  await assert.rejects(processComando(simular, semHistorico), /histórico fora do ar/);
  assert.equal(enviados.length, 0);
  await processComando(simular, dependencias);
  await assert.rejects(processComando(normalizar, semHistorico), /histórico fora do ar/);
  assert.equal(getEstado().situacao, 'falha');
  assert.equal(etapas.length, 1);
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

test('se o banco falhar depois do envio, o resultado diz que o alerta saiu, e repetir depois do prazo envia o mesmo', async () => {
  const { dependencias, enviados, registros, advanceTempo } = createDependencias();
  const semConfirmacao = {
    ...dependencias,
    repositorio: { ...dependencias.repositorio, confirmEnvio: () => Promise.reject(new Error('banco fora do ar')) },
  };
  assert.deepEqual(await processComando(simular, semConfirmacao), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' });
  assert.ok(registros.some((registro) => registro.evento === 'confirmacao_do_envio_falhou'));
  advanceTempo(PRAZO_ENVIO_MS);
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
        return false;
      },
    },
  };
  assert.deepEqual(await processComando(normalizar, comTroca), { erro: 'estado_mudou' });
  assert.equal(getEstado().situacao, 'falha');
});

test('se a resposta da gravação se perder e ela for repetida, o mesmo clique envia o alerta', async () => {
  for (const gravacao of ['openFalha', 'claimEnvio'] as const) {
    const { dependencias, enviados } = createDependencias();
    const { repositorio } = dependencias;
    if (gravacao === 'claimEnvio') await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
    const comRepeticao = {
      ...dependencias,
      repositorio: {
        ...repositorio,
        async [gravacao](...pedido: Parameters<typeof repositorio.openFalha>) {
          await repositorio[gravacao](...pedido);
          return repositorio[gravacao](...pedido);
        },
      },
    };
    assert.deepEqual(await processComando(simular, comRepeticao), { resultado: 'alerta_enviado', chamadoId: 'cha-0001' }, gravacao);
    assert.equal(enviados.length, 1);
  }
});

test('o fim atrasado de um envio com falha não libera a reserva de outro clique', async () => {
  const { dependencias, enviados, advanceTempo } = createDependencias();
  const interrompido = { ...dependencias, fila: { sendAlerta: () => Promise.reject(new Error('Lambda interrompida')) } };
  const comEnvioLento = {
    ...dependencias,
    fila: {
      async sendAlerta() {
        advanceTempo(PRAZO_ENVIO_MS);
        await assert.rejects(processComando(simular, interrompido));
        return false;
      },
    },
  };
  assert.deepEqual(await processComando(simular, comEnvioLento), { erro: 'envio_falhou' });
  assert.deepEqual(await processComando(simular, dependencias), { erro: 'estado_mudou' });
  assert.equal(enviados.length, 0);
});

test('quem perde a reserva porque o envio acabou de terminar recebe que o alerta já foi enviado', async () => {
  const { dependencias, enviados, registros } = createDependencias();
  const { repositorio } = dependencias;
  await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
  const atrasado = {
    ...dependencias,
    repositorio: {
      ...repositorio,
      async claimEnvio(...pedido: Parameters<typeof repositorio.claimEnvio>) {
        await processComando(simular, dependencias);
        return repositorio.claimEnvio(...pedido);
      },
    },
  };
  assert.deepEqual(await processComando(simular, atrasado), { resultado: 'alerta_ja_enviado', chamadoId: 'cha-0001' });
  assert.equal(enviados.length, 1);
  assert.ok(!registros.some((registro) => registro.evento === 'envio_em_andamento'));
});

test('simular falha avisa quando a máquina foi normalizada no meio', async () => {
  for (const gravacao of ['openFalha', 'claimEnvio'] as const) {
    const { dependencias, enviados, getEstado } = createDependencias();
    if (gravacao === 'claimEnvio') await processComando(simular, { ...dependencias, fila: { sendAlerta: async () => false } });
    const comTroca = {
      ...dependencias,
      repositorio: {
        ...dependencias.repositorio,
        async [gravacao]() {
          await processComando(normalizar, dependencias);
          return false;
        },
      },
    };
    assert.deepEqual(await processComando(simular, comTroca), { erro: 'estado_mudou' }, gravacao);
    assert.equal(getEstado().situacao, 'normal');
    assert.equal(enviados.length, 0);
  }
});

const recusados = [
  { nome: 'máquina de outra empresa', pedido: { ...simular, empresaId: 'emp-outra' }, erro: 'maquina_desconhecida' },
  { nome: 'máquina desconhecida', pedido: { ...simular, maquinaId: 'maq-outra' }, erro: 'maquina_desconhecida' },
  { nome: 'ação desconhecida', pedido: { ...simular, acao: 'explodir' }, erro: 'pedido_invalido' },
  { nome: 'empresa vazia', pedido: { ...simular, empresaId: ' ' }, erro: 'pedido_invalido' },
  { nome: 'máquina vazia', pedido: { ...simular, maquinaId: '' }, erro: 'pedido_invalido' },
  { nome: 'campo a mais', pedido: { ...simular, valor: 9 }, erro: 'pedido_invalido' },
  { nome: 'campo a menos', pedido: maquina, erro: 'pedido_invalido' },
  { nome: 'pedido vazio', pedido: null, erro: 'pedido_invalido' },
];

for (const { nome, pedido, erro } of recusados) {
  test(`comando recusado, sem mudar o estado: ${nome}`, async () => {
    const { dependencias, enviados, getEstado } = createDependencias();
    assert.deepEqual(await processComando(pedido, dependencias), { erro });
    assert.deepEqual(getEstado(), { situacao: 'normal', falhas: [] });
    assert.equal(enviados.length, 0);
  });
}

test('toda resposta do comando segue o contrato', async () => {
  const { dependencias } = createDependencias();
  const semFila = { ...dependencias, fila: { sendAlerta: async () => false } };
  const respostas = [
    await processComando(normalizar, dependencias),
    await processComando(simular, semFila),
    ...(await Promise.all([processComando(simular, dependencias), processComando(simular, dependencias)])),
    await processComando(simular, dependencias),
    await processComando(normalizar, dependencias),
    await processComando({}, dependencias),
    await processComando({ ...simular, maquinaId: 'maq-outra' }, dependencias),
  ];
  assert.deepEqual(
    respostas.map((resposta) => ('erro' in resposta ? resposta.erro : resposta.resultado)),
    [
      'ja_normal',
      'envio_falhou',
      'alerta_enviado',
      'estado_mudou',
      'alerta_ja_enviado',
      'normalizada',
      'pedido_invalido',
      'maquina_desconhecida',
    ],
  );
  for (const resposta of respostas) assert.ok(isValido('resultado-comando', resposta), JSON.stringify(resposta));
});

test('os exemplos de comando do contrato são aceitos ou recusados como o contrato prevê', async () => {
  for (const { arquivo, dado } of listExemplos('comando-sensor')) {
    const resultado = await processComando(dado, createDependencias().dependencias);
    assert.equal('resultado' in resultado, arquivo.startsWith('valido-'), arquivo);
  }
});

test('os exemplos de consulta do contrato são aceitos ou recusados como o contrato prevê', async () => {
  for (const { arquivo, dado } of listExemplos('consulta-maquina')) {
    const { dependencias } = createDependencias();
    assert.equal('medida' in (await readMedida(dado, dependencias)), arquivo.startsWith('valido-'), arquivo);
    assert.equal('leituras' in (await readUltimaHora(dado, dependencias)), arquivo.startsWith('valido-'), arquivo);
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

test('a última hora segue o contrato e mostra a falha simulada e a volta ao normal', async () => {
  const { dependencias, advanceTempo } = createDependencias();
  const readValores = async () => {
    const resposta = await readUltimaHora(maquina, dependencias);
    assert.ok(isValido('lista-leituras', resposta));
    return 'leituras' in resposta ? resposta.leituras.map(({ medida }) => medida.valor) : [];
  };
  assert.ok((await readValores()).every((valor) => valor === 2.1));
  await processComando(simular, dependencias);
  assert.deepEqual((await readValores()).slice(-5), [2.1, 7.8, 7.8, 7.8, 7.8]);
  advanceTempo(1_000);
  await processComando(normalizar, dependencias);
  assert.deepEqual((await readValores()).slice(-6), [2.1, 7.8, 7.8, 7.8, 7.8, 2.1]);
  advanceTempo(1_000);
  await processComando(simular, dependencias);
  assert.deepEqual((await readValores()).slice(-4), [7.8, 7.8, 2.1, 7.8]);
  advanceTempo(1_000);
  assert.deepEqual((await readValores()).slice(-3), [2.1, 7.8, 7.8]);
});

test('simular falha com um estado velho não apaga uma falha encerrada no meio', async () => {
  const { dependencias, getEstado, advanceTempo } = createDependencias();
  const { repositorio } = dependencias;
  const atrasado = {
    ...dependencias,
    repositorio: {
      ...repositorio,
      async openFalha(...pedido: Parameters<typeof repositorio.openFalha>) {
        await processComando(simular, dependencias);
        advanceTempo(1_000);
        await processComando(normalizar, dependencias);
        return repositorio.openFalha(...pedido);
      },
    },
  };
  assert.deepEqual(await processComando(simular, atrasado), { erro: 'estado_mudou' });
  assert.deepEqual(getEstado(), {
    situacao: 'normal',
    falhas: [{ detectadoEm: '2026-12-31T12:00:00.000Z', fim: '2026-12-31T12:00:01.000Z' }],
  });
});

const consultasRecusadas = [
  { nome: 'sem empresa', pedido: { maquinaId: maquina.maquinaId }, erro: 'pedido_invalido' },
  { nome: 'com comando', pedido: simular, erro: 'pedido_invalido' },
  { nome: 'máquina de outra empresa', pedido: { ...maquina, empresaId: 'emp-outra' }, erro: 'maquina_desconhecida' },
  { nome: 'máquina que não existe', pedido: { ...maquina, maquinaId: 'maq-outra' }, erro: 'maquina_desconhecida' },
];

for (const { nome, pedido, erro } of consultasRecusadas) {
  test(`as consultas recusam no formato do contrato, sem mudar o estado: ${nome}`, async () => {
    const { dependencias, getEstado } = createDependencias();
    for (const consultar of [readMedida, readUltimaHora]) {
      const resposta = await consultar(pedido, dependencias);
      assert.deepEqual(resposta, { erro });
      assert.ok(isValido('recusa-consulta', resposta));
    }
    assert.deepEqual(getEstado(), { situacao: 'normal', falhas: [] });
  });
}
