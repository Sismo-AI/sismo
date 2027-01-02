import type { InputHTMLAttributes } from 'react';

type Props = InputHTMLAttributes<HTMLInputElement> & { rotulo: string };

export const Campo = ({ rotulo, ...atributos }: Props) => (
  <label className="campo">
    {rotulo}
    <input required {...atributos} />
  </label>
);
