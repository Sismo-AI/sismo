import type { Alerta, Dependencias, EstadoMaquina, Maquina, Registro } from '../src/tipos.ts';

export const maquina: Maquina = { empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204' };

export function createDependencias() {
  let estado: EstadoMaquina = { situacao: 'normal' };
  let sequencia = 0;
  const enviados: Alerta[] = [];
  const registros: Registro[] = [];
  const isMesmoChamado = (alerta: Alerta) => estado.situacao === 'falha' && estado.alerta.chamadoId === alerta.chamadoId;

  const dependencias: Dependencias = {
    repositorio: {
      getEstado: async () => structuredClone(estado),
      async openFalha(alerta) {
        if (estado.situacao === 'falha') return false;
        estado = { situacao: 'falha', alerta, alertaEnviado: false };
        return true;
      },
      async confirmEnvio(alerta) {
        if (estado.situacao !== 'falha' || !isMesmoChamado(alerta)) return false;
        estado = { ...estado, alertaEnviado: true };
        return true;
      },
      async closeFalha(alerta) {
        if (estado.situacao !== 'falha' || !isMesmoChamado(alerta)) return null;
        const anterior = estado;
        estado = { situacao: 'normal' };
        return anterior;
      },
    },
    fila: {
      async sendAlerta(alerta) {
        enviados.push(alerta);
        return true;
      },
    },
    getInstante: () => new Date('2026-12-31T12:00:00Z'),
    createIdentificadores() {
      sequencia += 1;
      return { alertaId: `ale-000${sequencia}`, chamadoId: `cha-000${sequencia}` };
    },
    writeRegistro: (registro) => registros.push(registro),
  };

  return { dependencias, enviados, registros, getEstado: () => estado };
}
