import { PALETAS } from '../cena/paletas.ts';
import { formatVibracao } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { MaquinaPainel } from '../tipos.ts';
import { getSituacaoMaquina } from './get-situacao.ts';

type Props = { maquinas: MaquinaPainel[]; escolhidaId: string | undefined; onEscolher: (maquinaId: string) => void };

export const ListaMaquinas = ({ maquinas, escolhidaId, onEscolher }: Props) => (
  <section className="maquinas" aria-labelledby="titulo-maquinas">
    <h2 id="titulo-maquinas">Máquinas</h2>
    <ul>
      {maquinas.map((maquina) => (
        <li key={maquina.maquinaId} style={{ '--brilho': PALETAS[getSituacaoMaquina(maquina).cena].brilho }}>
          <button type="button" aria-pressed={maquina.maquinaId === escolhidaId} onClick={() => onEscolher(maquina.maquinaId)}>
            <span className="maquina-selo">
              <Icone nome={getSituacaoMaquina(maquina).icone} />
            </span>
            <span className="maquina-nome">
              <strong>{maquina.nome}</strong> <span>{getSituacaoMaquina(maquina).nome}</span>
            </span>{' '}
            {maquina.leitura.estado === 'disponivel' && (
              <span className="maquina-valor">{formatVibracao(maquina.leitura.dados.medida.valor)} mm/s</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  </section>
);
