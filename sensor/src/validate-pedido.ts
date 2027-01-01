import { MAQUINAS } from './configuracao.ts';
import type { AcaoSensor, ComandoSensor, ErroPedido, Maquina } from './tipos.ts';

const ACOES: AcaoSensor[] = ['simular_falha', 'normalizar'];

function hasSomenteCampos(pedido: unknown, campos: string[]): pedido is Record<string, unknown> {
  if (typeof pedido !== 'object' || pedido === null || Array.isArray(pedido)) return false;
  const recebidos = Object.keys(pedido);
  return recebidos.length === campos.length && campos.every((campo) => recebidos.includes(campo));
}

function findMaquina(pedido: Record<string, unknown>): Maquina | ErroPedido {
  if (typeof pedido.empresaId !== 'string' || typeof pedido.maquinaId !== 'string') return { erro: 'pedido_invalido' };
  if (!pedido.empresaId.trim() || !pedido.maquinaId.trim()) return { erro: 'pedido_invalido' };
  const maquina = MAQUINAS.find((item) => item.empresaId === pedido.empresaId && item.maquinaId === pedido.maquinaId);
  return maquina ?? { erro: 'maquina_desconhecida' };
}

export function validatePedidoLeitura(pedido: unknown): Maquina | ErroPedido {
  return hasSomenteCampos(pedido, ['empresaId', 'maquinaId']) ? findMaquina(pedido) : { erro: 'pedido_invalido' };
}

export function validateComando(pedido: unknown): ComandoSensor | ErroPedido {
  if (!hasSomenteCampos(pedido, ['empresaId', 'maquinaId', 'acao'])) return { erro: 'pedido_invalido' };
  const acao = ACOES.find((item) => item === pedido.acao);
  if (!acao) return { erro: 'pedido_invalido' };
  const maquina = findMaquina(pedido);
  return 'erro' in maquina ? maquina : { ...maquina, acao };
}
