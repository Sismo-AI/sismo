import { isDeepStrictEqual } from 'node:util';
import { PRAZO_ENVIO_MS } from '../src/configuracao.ts';
import type { Alerta, Dependencias, EstadoMaquina, EtapaChamado, Maquina, Registro } from '../src/tipos.ts';

export const maquina: Maquina = { empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204' };

export function createDependencias() {
  let estado: EstadoMaquina = { situacao: 'normal', falhas: [] };
  let sequencia = 0;
  let instante = new Date('2026-12-31T12:00:00Z');
  let reservas = 0;
  let reservadoAte = 0;
  let reservadoPor = '';
  const enviados: Alerta[] = [];
  const registros: Registro[] = [];
  const etapas: EtapaChamado[] = [];
  const isMesmoChamado = (alerta: Alerta) => estado.situacao === 'falha' && estado.alerta.chamadoId === alerta.chamadoId;

  const dependencias: Dependencias = {
    repositorio: {
      getEstado: async () => structuredClone(estado),
      async openFalha(alerta, { reservaId, instante: agora }, etapa, falhas) {
        if (estado.situacao === 'falha' || !isDeepStrictEqual(estado.falhas, falhas)) return false;
        estado = { situacao: 'falha', alerta, alertaEnviado: false, falhas };
        etapas.push(etapa);
        reservadoAte = agora.getTime() + PRAZO_ENVIO_MS;
        reservadoPor = reservaId;
        return true;
      },
      async claimEnvio(alerta, { reservaId, instante: agora }) {
        if (estado.situacao !== 'falha' || !isMesmoChamado(alerta) || estado.alertaEnviado) return false;
        if (reservadoAte > agora.getTime() && reservadoPor !== reservaId) return false;
        reservadoAte = agora.getTime() + PRAZO_ENVIO_MS;
        reservadoPor = reservaId;
        return true;
      },
      async releaseEnvio(alerta, { reservaId }) {
        if (isMesmoChamado(alerta) && reservadoPor === reservaId) reservadoAte = 0;
      },
      async confirmEnvio(alerta) {
        if (estado.situacao !== 'falha' || !isMesmoChamado(alerta)) return false;
        estado = { ...estado, alertaEnviado: true };
        return true;
      },
      async closeFalha({ alerta, alertaEnviado }, etapa, falhas) {
        if (estado.situacao !== 'falha' || !isMesmoChamado(alerta) || estado.alertaEnviado !== alertaEnviado) return false;
        estado = { situacao: 'normal', falhas };
        etapas.push(etapa);
        return true;
      },
    },
    fila: {
      async sendAlerta(alerta) {
        enviados.push(alerta);
        return true;
      },
    },
    getInstante: () => instante,
    createIdentificadores() {
      sequencia += 1;
      return { alertaId: `ale-000${sequencia}`, chamadoId: `cha-000${sequencia}` };
    },
    createReservaId: () => `reserva-${(reservas += 1)}`,
    writeRegistro: (registro) => registros.push(registro),
  };

  return {
    dependencias,
    enviados,
    registros,
    etapas,
    getEstado: () => estado,
    advanceTempo: (ms: number) => (instante = new Date(instante.getTime() + ms)),
  };
}
