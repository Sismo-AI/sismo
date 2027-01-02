import { useState, type ReactNode } from 'react';
import { Cabecalho } from '../cabecalho.tsx';
import { ListaMaquinas } from '../painel/lista-maquinas.tsx';
import type { ClienteApi, ErroApi, Painel, Papel } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';
import { LimitesMaquina } from './limites-maquina.tsx';

type Props = { api: ClienteApi; papel: Papel; menu: ReactNode; onSessaoEncerrada: () => void };

const TEXTO = 'O agente só compra sozinho dentro destes valores. Acima deles, ele pede aprovação.';

function getTexto(painel: Painel | null, erro: ErroApi | null): string {
  if (!painel) return erro ? 'Não conseguimos buscar as máquinas agora. Nenhum limite foi mudado.' : 'Buscando as máquinas.';
  return painel.maquinas.length === 0 ? 'Sua empresa ainda não tem máquina cadastrada.' : TEXTO;
}

export function TelaLimites({ api, papel, menu, onSessaoEncerrada }: Props) {
  const { dados: painel, erro, recarregar } = useBusca(api.getPainel, { onSessaoEncerrada });
  const [escolhidaId, setEscolhidaId] = useState<string>();
  const maquinas = painel?.maquinas ?? [];
  const maquina = maquinas.length === 1 ? maquinas[0] : maquinas.find(({ maquinaId }) => maquinaId === escolhidaId);

  return (
    <main className="pagina">
      <Cabecalho titulo="Limites do agente" texto={getTexto(painel, erro)} menu={menu} isErro={!painel && erro !== null}>
        {!painel && erro && (
          <button type="button" className="botao" onClick={recarregar}>
            Tentar de novo
          </button>
        )}
        {maquinas.length > 1 && <ListaMaquinas maquinas={maquinas} escolhidaId={escolhidaId} onEscolher={setEscolhidaId} />}
      </Cabecalho>
      <div className="cartoes">
        {maquina && (
          <LimitesMaquina key={maquina.maquinaId} api={api} papel={papel} maquina={maquina} onSessaoEncerrada={onSessaoEncerrada} />
        )}
        {!maquina && maquinas.length > 1 && (
          <section className="cartao cartao-livre">
            <h2>Escolha uma máquina</h2>
            <p>Cada máquina tem os próprios limites. Mudar uma não muda as outras.</p>
          </section>
        )}
      </div>
    </main>
  );
}
