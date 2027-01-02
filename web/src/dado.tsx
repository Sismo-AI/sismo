import type { ReactNode } from 'react';

export const Dado = ({ nome, valor }: { nome: string; valor: ReactNode }) => (
  <div>
    <dt>{nome}</dt>
    <dd>{valor}</dd>
  </div>
);
