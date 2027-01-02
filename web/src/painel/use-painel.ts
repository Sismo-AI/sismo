import { INTERVALO_COM_CHAMADO_MS, INTERVALO_SEM_CHAMADO_MS } from '../configuracao.ts';
import type { ClienteApi, ErroApi, Painel } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';

export type EstadoPainel = { painel: Painel | null; atualizadoEm: Date | null; erro: ErroApi | null };

const hasChamadoAberto = (painel: Painel | null): boolean =>
  painel?.maquinas.some(({ chamado }) => chamado?.estado === 'disponivel' && chamado.dados !== null) ?? false;

export const getIntervalo = (painel: Painel | null): number =>
  hasChamadoAberto(painel) ? INTERVALO_COM_CHAMADO_MS : INTERVALO_SEM_CHAMADO_MS;

export function usePainel(api: ClienteApi, onSessaoEncerrada: () => void): EstadoPainel {
  const { dados, atualizadoEm, erro } = useBusca(api.getPainel, { onSessaoEncerrada, getIntervalo });
  return { painel: dados, atualizadoEm, erro };
}
