import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simulateFalha, simulateLeituraFalha, simulateLeituraNormal } from '../src/simulate-leituras.ts';
import type { EstadoMaquina } from '../src/tipos.ts';
import { normalizeMaquina, registerLeituras } from '../src/update-maquina.ts';
import { createValidador, readContrato } from './load-contratos.ts';

const isValido = createValidador();
const maquina = { empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204' };
const instante = new Date('2026-12-30T12:00:00Z');
const primeira = { alertaId: 'ale-0001', chamadoId: 'cha-0001' };
const segunda = { alertaId: 'ale-0002', chamadoId: 'cha-0002' };
const normal: EstadoMaquina = { situacao: 'normal' };

test('a falha simulada tem quatro leituras em 15 segundos, a última no instante do clique', () => {
  assert.deepEqual(
    simulateFalha(maquina, instante).map((leitura) => leitura.medidoEm),
    ['2026-12-30T11:59:45.000Z', '2026-12-30T11:59:50.000Z', '2026-12-30T11:59:55.000Z', '2026-12-30T12:00:00.000Z'],
  );
});

test('as leituras seguem o contrato e usam os valores dos exemplos', () => {
  const leituraNormal = simulateLeituraNormal(maquina, instante);
  const leituraFalha = simulateLeituraFalha(maquina, instante);
  assert.ok(isValido('leitura', leituraNormal));
  assert.ok(isValido('leitura', leituraFalha));
  assert.equal(leituraNormal.normal, true);
  assert.equal(leituraFalha.normal, false);
  assert.deepEqual(leituraNormal.medida, readContrato('exemplos/leitura/valido-normalizada.json').medida);
  assert.deepEqual(leituraFalha.medida, readContrato('exemplos/alerta/valido-vibracao-alta.json').medida);
});

test('a falha abre um alerta no formato do contrato', () => {
  const { estado, alertaNovo } = registerLeituras(normal, simulateFalha(maquina, instante), primeira);
  assert.ok(isValido('alerta', alertaNovo));
  assert.deepEqual(alertaNovo, {
    ...primeira,
    ...maquina,
    detectadoEm: '2026-12-30T12:00:00.000Z',
    medida: { grandeza: 'vibracao_rms_mm_s', valor: 7.8, limiteNormal: 4.5 },
  });
  assert.deepEqual(estado, { situacao: 'falha', alerta: alertaNovo, alertaEnviado: false });
});

test('leitura normal e pico curto não abrem alerta', () => {
  for (const leituras of [[simulateLeituraNormal(maquina, instante)], simulateFalha(maquina, instante).slice(1)]) {
    assert.deepEqual(registerLeituras(normal, leituras, primeira), { estado: normal, alertaNovo: null });
  }
});

test('falha repetida mantém o primeiro alerta', () => {
  const { estado } = registerLeituras(normal, simulateFalha(maquina, instante), primeira);
  assert.deepEqual(registerLeituras(estado, simulateFalha(maquina, instante), segunda), { estado, alertaNovo: null });
});

test('depois de normalizar, uma nova falha abre outro alerta', () => {
  const { alertaNovo } = registerLeituras(normalizeMaquina(), simulateFalha(maquina, instante), segunda);
  assert.equal(alertaNovo?.chamadoId, 'cha-0002');
});
