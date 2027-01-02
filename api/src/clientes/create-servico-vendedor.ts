import type { ServicoVendedor } from '../tipos.ts';
import { callFuncao, type ClienteLambda } from './call-funcao.ts';

type Opcoes = { funcaoCenario: string; prazoMs: number };

export const createServicoVendedor = (cliente: ClienteLambda, { funcaoCenario, prazoMs }: Opcoes): ServicoVendedor => ({
  changeCenario: ({ cenario }) => callFuncao(cliente, { funcao: funcaoCenario, pedido: { cenario }, prazoMs }),
});
