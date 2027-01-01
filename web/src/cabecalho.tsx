import type { ReactNode } from 'react';
import { Cena } from './cena/cena.tsx';

type Props = { titulo: string; texto: string; menu: ReactNode; isErro?: boolean; children?: ReactNode };

export const Cabecalho = ({ titulo, texto, menu, isErro = false, children }: Props) => (
  <section className="heroi">
    <Cena nome={isErro ? 'erro' : 'normal'} />
    {menu}
    <div className="heroi-conteudo">
      <div className="heroi-texto">
        <h1 className="titulo-grande">{titulo}</h1>
        <p role={isErro ? 'alert' : undefined}>{texto}</p>
      </div>
      {children}
    </div>
  </section>
);
