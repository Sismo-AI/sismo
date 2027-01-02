import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { PRAZO_COMPRA_MS, PRAZO_SERVICO_MS, type Configuracao } from '../configuracao.ts';
import { createRepositorioConversa } from '../chat/create-repositorio-conversa.ts';
import { createRepositorioContas } from '../create-repositorio-contas.ts';
import type { Dependencias, DependenciasChat } from '../tipos.ts';
import { createVerificadorCognito, createVerifyToken } from '../verify-token.ts';
import { writeRegistro } from '../write-registro.ts';
import { createServicoChat } from './create-servico-chat.ts';
import { createServicoSensor } from './create-servico-sensor.ts';
import { createServicoVendedor } from './create-servico-vendedor.ts';
import { rejectNaoLigado, SERVICOS_NAO_LIGADOS } from './servicos-nao-ligados.ts';

const createClientes = () => ({ banco: DynamoDBDocumentClient.from(new DynamoDBClient()), funcoes: new LambdaClient() });

export const createDependencias = (configuracao: Configuracao, { banco, funcoes } = createClientes()): Dependencias => ({
  ...SERVICOS_NAO_LIGADOS,
  verifyToken: createVerifyToken(createVerificadorCognito(configuracao)),
  contas: createRepositorioContas(banco, { tabela: configuracao.tabelaContas, prazoMs: PRAZO_SERVICO_MS }),
  conversa: createRepositorioConversa(banco, { tabela: configuracao.tabelaConversas, prazoMs: PRAZO_SERVICO_MS }),
  chat: createServicoChat(funcoes, { funcaoResposta: configuracao.funcaoResposta, prazoMs: PRAZO_SERVICO_MS }),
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

export const createDependenciasChat = (
  { tabelaConversas }: Pick<Configuracao, 'tabelaConversas'>,
  { banco }: Pick<ReturnType<typeof createClientes>, 'banco'> = createClientes(),
): DependenciasChat => ({
  conversa: createRepositorioConversa(banco, { tabela: tabelaConversas, prazoMs: PRAZO_SERVICO_MS }),
  agente: { answerChat: rejectNaoLigado },
  prazoServicoMs: PRAZO_SERVICO_MS,
  getAgora: () => new Date(),
  writeRegistro,
});
