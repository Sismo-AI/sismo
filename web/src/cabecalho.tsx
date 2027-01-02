import type { ReactNode } from 'react';
import { Cena } from './cena/cena.tsx';
import { PALETAS, type NomeCena } from './cena/paletas.ts';
import { Icone, type NomeIcone } from './icone.tsx';

type Props = {
  titulo: string;
  texto: string;
  menu: ReactNode;
  isErro?: boolean;
  cena?: NomeCena;
  situacao?: { nome: string; icone: NomeIcone };
  children?: ReactNode;
};

export function Cabecalho({ titulo, texto, menu, isErro = false, cena = 'normal', situacao, children }: Props) {
  const nomeCena = isErro ? 'erro' : cena;
  return (
    <section className="heroi" style={{ '--brilho': PALETAS[nomeCena].brilho }}>
      <Cena nome={nomeCena} />
      {menu}
      <div className="heroi-conteudo">
        <div className="heroi-texto">
          <h1 className={situacao ? undefined : 'titulo-grande'}>{titulo}</h1>
          {situacao ? (
            <div className="situacao" role="status">
              <span className="situacao-selo">
                <Icone nome={situacao.icone} />
              </span>
              <div>
                <strong>{situacao.nome}</strong>
                <p>{texto}</p>
              </div>
            </div>
          ) : (
            <p role={isErro ? 'alert' : undefined}>{texto}</p>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}
