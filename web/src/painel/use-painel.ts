import { useEffect, useEffectEvent, useState } from 'react';
import { INTERVALO_COM_CHAMADO_MS, INTERVALO_SEM_CHAMADO_MS } from '../configuracao.ts';
import type { ClienteApi, ErroApi, Painel } from '../tipos.ts';

export type EstadoPainel = { painel: Painel | null; atualizadoEm: Date | null; erro: ErroApi | null };

const hasChamadoAberto = (painel: Painel | null): boolean =>
  painel?.maquinas.some(({ chamado }) => chamado?.estado === 'disponivel' && chamado.dados !== null) ?? false;

export const getIntervalo = (painel: Painel | null): number =>
  hasChamadoAberto(painel) ? INTERVALO_COM_CHAMADO_MS : INTERVALO_SEM_CHAMADO_MS;

export function usePainel(api: ClienteApi, onSessaoEncerrada: () => void): EstadoPainel {
  const [estado, setEstado] = useState<EstadoPainel>({ painel: null, atualizadoEm: null, erro: null });
  const encerrar = useEffectEvent(onSessaoEncerrada);

  useEffect(() => {
    let ativo = true;
    let buscando = false;
    let ultimo: Painel | null = null;
    let relogio: ReturnType<typeof setTimeout> | undefined;

    async function buscar() {
      clearTimeout(relogio);
      if (buscando) return;
      buscando = true;
      const resposta = await api.getPainel();
      buscando = false;
      if (!ativo) return;
      if ('erro' in resposta) {
        if (resposta.erro === 'sessao_encerrada') return encerrar();
        setEstado((anterior) => ({ ...anterior, erro: resposta.erro }));
      } else {
        ultimo = resposta.dados;
        setEstado({ painel: ultimo, atualizadoEm: new Date(), erro: null });
      }
      if (document.visibilityState === 'visible') relogio = setTimeout(buscar, getIntervalo(ultimo));
    }

    function acompanharAba() {
      if (document.visibilityState === 'visible') void buscar();
      else clearTimeout(relogio);
    }

    void buscar();
    document.addEventListener('visibilitychange', acompanharAba);
    return () => {
      ativo = false;
      clearTimeout(relogio);
      document.removeEventListener('visibilitychange', acompanharAba);
    };
  }, [api]);

  return estado;
}
