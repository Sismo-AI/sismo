import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Cabecalho } from '../cabecalho.tsx';
import { INTERVALO_SEM_CHAMADO_MS } from '../configuracao.ts';
import { formatInstante } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { ChamadoDaLista, ClienteApi, ErroApi } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';

const getIntervalo = (): number => INTERVALO_SEM_CHAMADO_MS;

type Props = { api: ClienteApi; menu: ReactNode; onSessaoEncerrada: () => void };

function getTexto(chamados: ChamadoDaLista[] | undefined, erro: ErroApi | null): string {
  if (!chamados) return erro ? 'Não conseguimos buscar os chamados agora.' : 'Buscando os chamados.';
  const abertos = chamados.filter(({ resolvidoEm }) => resolvidoEm === null).length;
  if (abertos === 0) return 'Nenhum chamado aberto.';
  return abertos === 1 ? '1 chamado aberto.' : `${abertos} chamados abertos.`;
}

export function TelaChamados({ api, menu, onSessaoEncerrada }: Props) {
  const { dados, erro, recarregar } = useBusca(api.listChamados, { onSessaoEncerrada, getIntervalo });
  const chamados = dados?.chamados;
  return (
    <main className="pagina">
      <Cabecalho titulo="Chamados" texto={getTexto(chamados, erro)} menu={menu} isErro={!chamados && erro !== null}>
        {!chamados && erro && (
          <button type="button" className="botao" onClick={() => void recarregar()}>
            Tentar de novo
          </button>
        )}
      </Cabecalho>
      <div className="cartoes">
        {chamados && (
          <section className="cartao cartao-livre" aria-labelledby="titulo-chamados">
            <h2 id="titulo-chamados">Do mais novo para o mais antigo</h2>
            {chamados.length === 0 && <p>O agente abre um chamado quando a vibração passa do limite.</p>}
            <ul className="chamados">
              {chamados.map((chamado) => (
                <ItemChamado key={chamado.chamadoId} chamado={chamado} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

const ItemChamado = ({ chamado: { chamadoId, maquinaNome, abertoEm, resolvidoEm } }: { chamado: ChamadoDaLista }) => (
  <li>
    <Link to={`/chamados/${chamadoId}`}>
      <strong>{maquinaNome}</strong> <span>Aberto {formatInstante(abertoEm)}</span>{' '}
      <span className={`selo ${resolvidoEm ? 'selo-certo' : 'selo-espera'}`}>
        <Icone nome={resolvidoEm ? 'normal' : 'alerta'} /> {resolvidoEm ? 'Resolvido' : 'Aberto'}
      </span>
    </Link>
  </li>
);
