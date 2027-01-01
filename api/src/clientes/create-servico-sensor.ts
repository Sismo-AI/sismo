import type { ServicoSensor } from '../tipos.ts';
import { callFuncao, type ClienteLambda } from './call-funcao.ts';
import { rejectNaoLigado } from './servicos-nao-ligados.ts';

export const createServicoSensor = (cliente: ClienteLambda, funcaoLeitura: string): ServicoSensor => ({
  readLeitura: ({ empresaId, maquinaId }) => callFuncao(cliente, funcaoLeitura, { empresaId, maquinaId }),
  listLeituras: rejectNaoLigado,
});
