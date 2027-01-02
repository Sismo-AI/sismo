import { simulateLeituraFalha, simulateLeituraNormal } from './simulate-leituras.ts';
import type { Dependencias, ResultadoLeitura } from './tipos.ts';
import { validatePedidoLeitura } from './validate-pedido.ts';

type DependenciasLeitura = Pick<Dependencias, 'getInstante' | 'writeRegistro'> & {
  repositorio: Pick<Dependencias['repositorio'], 'getEstado'>;
};

export async function readMedida(pedido: unknown, dependencias: DependenciasLeitura): Promise<ResultadoLeitura> {
  const { repositorio, getInstante, writeRegistro } = dependencias;
  const maquina = validatePedidoLeitura(pedido);
  if ('erro' in maquina) {
    writeRegistro({ evento: 'leitura_recusada', motivo: maquina.erro });
    return maquina;
  }
  const { situacao } = await repositorio.getEstado(maquina);
  return situacao === 'falha' ? simulateLeituraFalha(maquina, getInstante()) : simulateLeituraNormal(maquina, getInstante());
}
