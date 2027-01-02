import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { PRAZO_COMPRA_MS, PRAZO_SERVICO_MS, type Configuracao } from '../configuracao.ts';
import { createRepositorioContas } from '../create-repositorio-contas.ts';
import type { Dependencias } from '../tipos.ts';
import { createVerificadorCognito, createVerifyToken } from '../verify-token.ts';
import { writeRegistro } from '../write-registro.ts';
import { createServicoSensor } from './create-servico-sensor.ts';
import { createServicoVendedor } from './create-servico-vendedor.ts';
import { SERVICOS_NAO_LIGADOS } from './servicos-nao-ligados.ts';

const createClientes = () => ({ banco: DynamoDBDocumentClient.from(new DynamoDBClient()), funcoes: new LambdaClient() });

export const createDependencias = (configuracao: Configuracao, { banco, funcoes } = createClientes()): Dependencias => ({
  ...SERVICOS_NAO_LIGADOS,
  verifyToken: createVerifyToken(createVerificadorCognito(configuracao)),
  contas: createRepositorioContas(banco, { tabela: configuracao.tabelaContas, prazoMs: PRAZO_SERVICO_MS }),
  sensor: createServicoSensor(funcoes, {
    funcaoLeitura: configuracao.funcaoLeitura,
    funcaoComando: configuracao.demonstracao?.funcaoComando,
    prazoMs: PRAZO_SERVICO_MS,
  }),
  ...(configuracao.demonstracao
    ? { vendedor: createServicoVendedor(funcoes, { funcaoCenario: configuracao.demonstracao.funcaoCenario, prazoMs: PRAZO_SERVICO_MS }) }
    : {}),
  demonstracao: configuracao.demonstracao,
  maquinas: configuracao.maquinas,
  origemDaTela: configuracao.origemDaTela,
  prazoServicoMs: PRAZO_SERVICO_MS,
  prazoCompraMs: PRAZO_COMPRA_MS,
  getAgora: () => new Date(),
  writeRegistro,
});
