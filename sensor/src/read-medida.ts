import { simulateLeituraFalha, simulateLeituraNormal } from './simulate-leituras.ts';
import type { DependenciasConsulta, ResultadoLeitura } from './tipos.ts';
import { validatePedidoLeitura } from './validate-pedido.ts';

export async function readMedida(pedido: unknown, dependencias: DependenciasConsulta): Promise<ResultadoLeitura> {
  const { repositorio, getInstante, writeRegistro } = dependencias;
  const maquina = validatePedidoLeitura(pedido);
  if ('erro' in maquina) {
    writeRegistro({ evento: 'leitura_recusada', motivo: maquina.erro });
    return maquina;
  }
  const { situacao } = await repositorio.getEstado(maquina);
  return situacao === 'falha' ? simulateLeituraFalha(maquina, getInstante()) : simulateLeituraNormal(maquina, getInstante());
}
