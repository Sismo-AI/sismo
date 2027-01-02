import { listLeituras } from './list-leituras.ts';
import type { DependenciasConsulta, ResultadoUltimaHora } from './tipos.ts';
import { validatePedidoLeitura } from './validate-pedido.ts';

export async function readUltimaHora(pedido: unknown, dependencias: DependenciasConsulta): Promise<ResultadoUltimaHora> {
  const { repositorio, getInstante, writeRegistro } = dependencias;
  const maquina = validatePedidoLeitura(pedido);
  if ('erro' in maquina) {
    writeRegistro({ evento: 'ultima_hora_recusada', motivo: maquina.erro });
    return maquina;
  }
  return { leituras: listLeituras(maquina, await repositorio.getEstado(maquina), getInstante()) };
}
