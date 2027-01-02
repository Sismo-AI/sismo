import type { ServicoSensor } from '../tipos.ts';
import { callFuncao, type ClienteLambda } from './call-funcao.ts';
import { rejectNaoLigado } from './servicos-nao-ligados.ts';

type Opcoes = { funcaoLeitura: string; funcaoComando?: string | undefined; prazoMs: number };

export const createServicoSensor = (cliente: ClienteLambda, { funcaoLeitura, funcaoComando, prazoMs }: Opcoes): ServicoSensor => ({
  readLeitura: ({ empresaId, maquinaId }) => callFuncao(cliente, { funcao: funcaoLeitura, pedido: { empresaId, maquinaId }, prazoMs }),
  listLeituras: rejectNaoLigado,
  runComando: ({ empresaId, maquinaId, acao }) =>
    funcaoComando ? callFuncao(cliente, { funcao: funcaoComando, pedido: { empresaId, maquinaId, acao }, prazoMs }) : rejectNaoLigado(),
});
