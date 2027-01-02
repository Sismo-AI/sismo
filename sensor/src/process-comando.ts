import { createEtapaAlerta, createEtapaNormalizacao } from './create-etapa.ts';
import { simulateFalha } from './simulate-leituras.ts';
import type { Alerta, Dependencias, EstadoFalha, Maquina, ReservaEnvio, ResultadoComando } from './tipos.ts';
import { endFalha, registerLeituras } from './update-maquina.ts';
import { validateComando } from './validate-pedido.ts';
import { getTipoErro } from './write-registro.ts';

async function releaseReserva(
  alerta: Alerta,
  reserva: ReservaEnvio,
  { repositorio, writeRegistro }: Pick<Dependencias, 'repositorio' | 'writeRegistro'>,
) {
  try {
    await repositorio.releaseEnvio(alerta, reserva);
  } catch (erro) {
    writeRegistro({ evento: 'liberacao_do_envio_falhou', chamadoId: alerta.chamadoId, tipo: getTipoErro(erro) });
  }
}

async function deliverAlerta(
  alerta: Alerta,
  reserva: ReservaEnvio,
  { repositorio, fila, writeRegistro }: Dependencias,
): Promise<ResultadoComando> {
  const { chamadoId, alertaId } = alerta;
  if (!(await fila.sendAlerta(alerta))) {
    writeRegistro({ evento: 'envio_falhou', chamadoId, alertaId });
    await releaseReserva(alerta, reserva, { repositorio, writeRegistro });
    return { erro: 'envio_falhou' };
  }
  try {
    if (!(await repositorio.confirmEnvio(alerta))) {
      writeRegistro({ evento: 'alerta_enviado_apos_normalizar', chamadoId, alertaId });
      return { erro: 'estado_mudou' };
    }
  } catch (erro) {
    writeRegistro({ evento: 'confirmacao_do_envio_falhou', chamadoId, alertaId, tipo: getTipoErro(erro) });
    return { resultado: 'alerta_enviado', chamadoId };
  }
  writeRegistro({ evento: 'alerta_enviado', chamadoId, alertaId });
  return { resultado: 'alerta_enviado', chamadoId };
}

async function resumeFalha(estado: EstadoFalha, reserva: ReservaEnvio, dependencias: Dependencias): Promise<ResultadoComando> {
  if (estado.alertaEnviado) return { resultado: 'alerta_ja_enviado', chamadoId: estado.alerta.chamadoId };
  const { repositorio, writeRegistro } = dependencias;
  if (await repositorio.claimEnvio(estado.alerta, reserva)) return deliverAlerta(estado.alerta, reserva, dependencias);
  const atual = await repositorio.getEstado(estado.alerta);
  if (atual.situacao === 'falha' && atual.alertaEnviado) return { resultado: 'alerta_ja_enviado', chamadoId: atual.alerta.chamadoId };
  if (atual.situacao === 'falha') writeRegistro({ evento: 'envio_em_andamento', chamadoId: atual.alerta.chamadoId });
  return { erro: 'estado_mudou' };
}

async function openFalha(maquina: Maquina, dependencias: Dependencias): Promise<ResultadoComando> {
  const { repositorio, getInstante, createIdentificadores, createReservaId } = dependencias;
  const reserva = { reservaId: createReservaId(), instante: getInstante() };
  const estado = await repositorio.getEstado(maquina);
  if (estado.situacao === 'falha') return resumeFalha(estado, reserva, dependencias);
  const { alertaNovo } = registerLeituras(estado, simulateFalha(maquina, reserva.instante), createIdentificadores());
  if (!alertaNovo) throw new Error('A falha simulada não atingiu a regra de detecção.');
  if (await repositorio.openFalha(alertaNovo, reserva, createEtapaAlerta(alertaNovo), estado.falhas))
    return deliverAlerta(alertaNovo, reserva, dependencias);
  const atual = await repositorio.getEstado(maquina);
  return atual.situacao === 'falha' ? resumeFalha(atual, reserva, dependencias) : { erro: 'estado_mudou' };
}

async function closeFalha(estado: EstadoFalha, dependencias: Dependencias): Promise<ResultadoComando> {
  const { repositorio, getInstante, writeRegistro } = dependencias;
  const { alerta, alertaEnviado } = estado;
  const { chamadoId, alertaId } = alerta;
  const instante = getInstante();
  if (await repositorio.closeFalha(estado, createEtapaNormalizacao(estado, instante), endFalha(estado, instante))) {
    if (!alertaEnviado) {
      const motivo = 'A máquina foi normalizada sem confirmação do envio. O alerta não será reenviado.';
      writeRegistro({ evento: 'alerta_descartado', chamadoId, alertaId, motivo });
    }
    writeRegistro({ evento: 'maquina_normalizada', chamadoId });
    return { resultado: 'normalizada' };
  }
  writeRegistro({ evento: 'normalizacao_nao_aplicada', chamadoId, alertaEnviado });
  const atual = await repositorio.getEstado(alerta);
  if (atual.situacao === 'normal') return { resultado: 'ja_normal' };
  const isEnvioTerminado = atual.alerta.chamadoId === chamadoId && !alertaEnviado && atual.alertaEnviado;
  return isEnvioTerminado ? closeFalha(atual, dependencias) : { erro: 'estado_mudou' };
}

async function normalizeEstado(maquina: Maquina, dependencias: Dependencias): Promise<ResultadoComando> {
  const estado = await dependencias.repositorio.getEstado(maquina);
  return estado.situacao === 'normal' ? { resultado: 'ja_normal' } : closeFalha(estado, dependencias);
}

export async function processComando(pedido: unknown, dependencias: Dependencias): Promise<ResultadoComando> {
  const comando = validateComando(pedido);
  if ('erro' in comando) {
    dependencias.writeRegistro({ evento: 'comando_recusado', motivo: comando.erro });
    return comando;
  }
  const { acao, ...maquina } = comando;
  return acao === 'simular_falha' ? openFalha(maquina, dependencias) : normalizeEstado(maquina, dependencias);
}
