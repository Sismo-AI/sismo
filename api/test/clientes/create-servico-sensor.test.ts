import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InvokeCommand } from '@aws-sdk/client-lambda';
import { createServicoSensor } from '../../src/clientes/create-servico-sensor.ts';
import { createDependencias, exemplo, loginComo, maquina } from '../create-dependencias.ts';

function createSensor(resposta: { Payload?: Uint8Array; FunctionError?: string }) {
  const enviados: unknown[] = [];
  const cliente = {
    async send(comando: InvokeCommand) {
      enviados.push(comando.input);
      return resposta;
    },
  };
  return { enviados, sensor: createServicoSensor(cliente as never, { funcaoLeitura: 'sensor-leitura', prazoMs: 1000 }) };
}

const toPayload = (dados: unknown) => new TextEncoder().encode(JSON.stringify(dados));

async function readLeituraDoPainel(resposta: Parameters<typeof createSensor>[0]) {
  const { app, registros } = createDependencias({ sensor: createSensor(resposta).sensor });
  const painel = (await (await app.request('/painel', loginComo('usu-ana'))).json()) as { maquinas: { leitura: unknown }[] };
  return { leitura: painel.maquinas[0]?.leitura, registros };
}

test('pede a leitura à função do sensor, só com a empresa e a máquina', async () => {
  const { enviados, sensor } = createSensor({ Payload: toPayload(exemplo) });
  assert.deepEqual(await sensor.readLeitura({ ...maquina, nome: 'Motor' } as never), exemplo);
  assert.deepEqual(enviados, [{ FunctionName: 'sensor-leitura', Payload: JSON.stringify(maquina) }]);
});

test('a leitura da função chega ao painel', async () => {
  const { leitura } = await readLeituraDoPainel({ Payload: toPayload(exemplo) });
  assert.deepEqual(leitura, { estado: 'disponivel', dados: exemplo });
});

test('erro, recusa ou resposta vazia da função deixam a leitura indisponível, sem vazar o detalhe', async () => {
  const falhas = [
    { FunctionError: 'Unhandled', Payload: toPayload({ errorMessage: 'detalhe interno' }) },
    { Payload: toPayload({ erro: 'maquina_desconhecida' }) },
    { Payload: new TextEncoder().encode('não é json') },
    {},
  ];
  for (const falha of falhas) {
    const { leitura, registros } = await readLeituraDoPainel(falha);
    assert.deepEqual(leitura, { estado: 'indisponivel' });
    assert.ok(!JSON.stringify(registros).includes('detalhe interno'));
  }
});
