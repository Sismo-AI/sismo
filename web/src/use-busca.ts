import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import type { ErroApi, Resposta } from './tipos.ts';

type Busca<T> = { dados: T | null; atualizadoEm: Date | null; erro: ErroApi | null };
type Opcoes<T> = { onSessaoEncerrada: () => void; getIntervalo?: (dados: T | null) => number };

export type EstadoBusca<T> = Busca<T> & { recarregar: () => Promise<void> };

const VAZIA = { dados: null, atualizadoEm: null, erro: null };

export function useBusca<T>(buscar: () => Promise<Resposta<T>>, { onSessaoEncerrada, getIntervalo }: Opcoes<T>): EstadoBusca<T> {
  const [estado, setEstado] = useState<Busca<T> & { origem: typeof buscar }>({ ...VAZIA, origem: buscar });
  const [pedido, setPedido] = useState<{ avisar: (() => void)[] }>({ avisar: [] });
  const encerrar = useEffectEvent(onSessaoEncerrada);
  const getEspera = useEffectEvent((dados: T | null) => getIntervalo?.(dados));

  useEffect(() => {
    let ativo = true;
    let buscando = false;
    let ultimo: T | null = null;
    let relogio: ReturnType<typeof setTimeout> | undefined;

    async function atualizar() {
      clearTimeout(relogio);
      if (buscando) return;
      buscando = true;
      const resposta = await buscar();
      buscando = false;
      if (!ativo) return;
      if ('erro' in resposta) {
        if (resposta.erro === 'sessao_encerrada') return encerrar();
        setEstado((anterior) => ({ ...(anterior.origem === buscar ? anterior : VAZIA), origem: buscar, erro: resposta.erro }));
      } else {
        ultimo = resposta.dados;
        setEstado({ dados: ultimo, atualizadoEm: new Date(), erro: null, origem: buscar });
      }
      pedido.avisar.forEach((avisar) => avisar());
      const espera = getEspera(ultimo);
      if (espera !== undefined && document.visibilityState === 'visible') relogio = setTimeout(atualizar, espera);
    }

    function acompanharAba() {
      if (document.visibilityState !== 'visible') clearTimeout(relogio);
      else if (getEspera(ultimo) !== undefined) void atualizar();
    }

    void atualizar();
    document.addEventListener('visibilitychange', acompanharAba);
    return () => {
      ativo = false;
      clearTimeout(relogio);
      document.removeEventListener('visibilitychange', acompanharAba);
    };
  }, [buscar, pedido]);

  const recarregar = useCallback(
    () => new Promise<void>((avisar) => setPedido((anterior) => ({ avisar: [...anterior.avisar, avisar] }))),
    [],
  );
  const { dados, atualizadoEm, erro } = estado.origem === buscar ? estado : VAZIA;
  return { dados, atualizadoEm, erro, recarregar };
}
