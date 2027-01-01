import type { ReactNode } from 'react';
import { Cena } from './cena/cena.tsx';

export const TelaEmConstrucao = ({ titulo, texto, menu }: { titulo: string; texto: string; menu: ReactNode }) => (
  <main className="pagina">
    <section className="heroi heroi-inteiro">
      <Cena nome="normal" />
      {menu}
      <div className="heroi-conteudo">
        <div className="heroi-texto">
          <h1 className="titulo-grande">{titulo}</h1>
          <p>{texto}</p>
        </div>
      </div>
    </section>
  </main>
);
