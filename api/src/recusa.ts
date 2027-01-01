import type { CodigoErro } from './respond-erro.ts';

export class Recusa extends Error {
  readonly codigo: CodigoErro;
  constructor(codigo: CodigoErro) {
    super(codigo);
    this.codigo = codigo;
  }
}
