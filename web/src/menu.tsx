import { NavLink } from 'react-router';
import { Icone } from './icone.tsx';
import type { Papel } from './tipos.ts';

type Item = { caminho: string; nome: string; soAdministrador?: boolean };

const ITENS: Item[] = [
  { caminho: '/', nome: 'Painel' },
  { caminho: '/chamados', nome: 'Chamado' },
  { caminho: '/aprovacoes', nome: 'Aprovações' },
  { caminho: '/limites', nome: 'Limites' },
  { caminho: '/equipe', nome: 'Equipe', soAdministrador: true },
];

export const listItens = (papel: Papel): Item[] => ITENS.filter((item) => !item.soAdministrador || papel === 'administrador');

export const Menu = ({ papel, onSair }: { papel: Papel; onSair: () => void }) => (
  <header className="topo">
    <p className="marca">
      <Icone nome="marca" /> Sismo
    </p>
    <nav aria-label="Telas">
      {listItens(papel).map(({ caminho, nome }) => (
        <NavLink key={caminho} to={caminho} end={caminho === '/'}>
          {nome}
        </NavLink>
      ))}
    </nav>
    <button type="button" className="sair" onClick={onSair}>
      Sair
    </button>
  </header>
);
