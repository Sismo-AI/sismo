import { simulateFalha } from './simulate-leituras.ts';
import type { Alerta, Dependencias, EstadoFalha, Maquina, ResultadoComando } from './tipos.ts';
import { registerLeituras } from './update-maquina.ts';
import { validateComando } from './validate-pedido.ts';
import { getTipoErro } from './write-registro.ts';

async function releaseReserva(alerta: Alerta, { repositorio, writeRegistro }: Pick<Dependencias, 'repositorio' | 'writeRegistro'>) {
  try {
    await repositorio.releaseEnvio(alerta);
  } catch (erro) {
    writeRegistro({ evento: 'liberacao_do_envio_falhou', chamadoId: alerta.chamadoId, tipo: getTipoErro(erro) });
  }
}

async function deliverAlerta(alerta: Alerta, { repositorio, fila, writeRegistro }: Dependencias): Promise<ResultadoComando> {
  const { chamadoId, alertaId } = alerta;
  if (!(await fila.sendAlerta(alerta))) {
    writeRegistro({ evento: 'envio_falhou', chamadoId, alertaId });
    await releaseReserva(alerta, { repositorio, writeRegistro });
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

async function resumeFalha(estado: EstadoFalha, dependencias: Dependencias): Promise<ResultadoComando> {
  if (estado.alertaEnviado) return { resultado: 'alerta_ja_enviado', chamadoId: estado.alerta.chamadoId };
  if (await dependencias.repositorio.claimEnvio(estado.alerta, dependencias.getInstante()))
    return deliverAlerta(estado.alerta, dependencias);
  dependencias.writeRegistro({ evento: 'envio_em_andamento', chamadoId: estado.alerta.chamadoId });
  return { erro: 'estado_mudou' };
}

async function openFalha(maquina: Maquina, dependencias: Dependencias): Promise<ResultadoComando> {
  const { repositorio, getInstante, createIdentificadores } = dependencias;
  const estado = await repositorio.getEstado(maquina);
  if (estado.situacao === 'falha') return resumeFalha(estado, dependencias);
  const instante = getInstante();
  const { alertaNovo } = registerLeituras(estado, simulateFalha(maquina, instante), createIdentificadores());
  if (!alertaNovo) throw new Error('A falha simulada não atingiu a regra de detecção.');
  if (await repositorio.openFalha(alertaNovo, instante)) return deliverAlerta(alertaNovo, dependencias);
  const atual = await repositorio.getEstado(maquina);
  return atual.situacao === 'falha' ? resumeFalha(atual, dependencias) : { erro: 'estado_mudou' };
}

async function closeFalha(maquina: Maquina, { repositorio, writeRegistro }: Dependencias): Promise<ResultadoComando> {
  const estado = await repositorio.getEstado(maquina);
  if (estado.situacao === 'normal') return { resultado: 'ja_normal' };
  const anterior = await repositorio.closeFalha(estado.alerta);
  const { chamadoId, alertaId } = estado.alerta;
  if (!anterior) {
    writeRegistro({ evento: 'normalizacao_nao_aplicada', chamadoId, alertaEnviado: estado.alertaEnviado });
    const atual = await repositorio.getEstado(maquina);
    return atual.situacao === 'normal' ? { resultado: 'ja_normal' } : { erro: 'estado_mudou' };
  }
  if (!anterior.alertaEnviado) {
    const motivo = 'A máquina foi normalizada sem confirmação do envio. O alerta não será reenviado.';
    writeRegistro({ evento: 'alerta_descartado', chamadoId, alertaId, motivo });
  }
  writeRegistro({ evento: 'maquina_normalizada', chamadoId });
  return { resultado: 'normalizada' };
}

export async function processComando(pedido: unknown, dependencias: Dependencias): Promise<ResultadoComando> {
  const comando = validateComando(pedido);
  if ('erro' in comando) {
    dependencias.writeRegistro({ evento: 'comando_recusado', motivo: comando.erro });
    return comando;
  }
  const { acao, ...maquina } = comando;
  return acao === 'simular_falha' ? openFalha(maquina, dependencias) : closeFalha(maquina, dependencias);
}
