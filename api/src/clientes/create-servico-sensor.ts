import type { ServicoSensor } from '../tipos.ts';
import { callFuncao, type ClienteLambda } from './call-funcao.ts';
import { rejectNaoLigado } from './servicos-nao-ligados.ts';

type Opcoes = { funcaoLeitura: string; prazoMs: number };

export const createServicoSensor = (cliente: ClienteLambda, { funcaoLeitura, prazoMs }: Opcoes): ServicoSensor => ({
  readLeitura: ({ empresaId, maquinaId }) => callFuncao(cliente, { funcao: funcaoLeitura, pedido: { empresaId, maquinaId }, prazoMs }),
  listLeituras: rejectNaoLigado,
});
