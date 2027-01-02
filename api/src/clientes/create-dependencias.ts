import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { PRAZO_ACESSO_MS, PRAZO_COMPRA_MS, PRAZO_SERVICO_MS, type Configuracao, type ConfiguracaoAvisos } from '../configuracao.ts';
import { createRepositorioAvisos } from '../avisos/create-repositorio-avisos.ts';
import { PRAZO_ENVIO_MS } from '../avisos/send-avisos.ts';
import { createRepositorioConversa } from '../chat/create-repositorio-conversa.ts';
import { createRepositorioContas } from '../create-repositorio-contas.ts';
import { createRepositorioEquipe } from '../equipe/create-repositorio-equipe.ts';
import type { Dependencias, DependenciasAvisos, DependenciasChat } from '../tipos.ts';
import { createVerificadorCognito, createVerifyToken } from '../verify-token.ts';
import { writeRegistro } from '../write-registro.ts';
import { createCorreio } from './create-correio.ts';
import { createServicoAcesso } from './create-servico-acesso.ts';
import { createServicoChat } from './create-servico-chat.ts';
import { createServicoSensor } from './create-servico-sensor.ts';
import { createServicoVendedor } from './create-servico-vendedor.ts';
import { rejectNaoLigado, SERVICOS_NAO_LIGADOS } from './servicos-nao-ligados.ts';

const createClientes = () => ({
  banco: DynamoDBDocumentClient.from(new DynamoDBClient()),
  funcoes: new LambdaClient(),
  login: new CognitoIdentityProviderClient(),
});

export const createDependencias = (configuracao: Configuracao, { banco, funcoes, login } = createClientes()): Dependencias => ({
  ...SERVICOS_NAO_LIGADOS,
  verifyToken: createVerifyToken(createVerificadorCognito(configuracao)),
  contas: createRepositorioContas(banco, { tabela: configuracao.tabelaContas, prazoMs: PRAZO_SERVICO_MS, writeRegistro }),
  equipe: createRepositorioEquipe(banco, { tabela: configuracao.tabelaContas, prazoMs: PRAZO_SERVICO_MS }),
  acesso: createServicoAcesso(login, { userPoolId: configuracao.userPoolId, prazoMs: PRAZO_ACESSO_MS }),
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

const createClientesAvisos = () => ({ banco: createClientes().banco, email: new SESv2Client() });

export const createDependenciasAvisos = (
  configuracao: ConfiguracaoAvisos,
  { banco, email } = createClientesAvisos(),
): DependenciasAvisos => ({
  contas: createRepositorioContas(banco, { tabela: configuracao.tabelaContas, prazoMs: PRAZO_SERVICO_MS, writeRegistro }),
  avisos: createRepositorioAvisos(banco, { tabela: configuracao.tabelaAvisos, prazoMs: PRAZO_SERVICO_MS }),
  correio: createCorreio(email, { remetente: configuracao.remetente, prazoMs: PRAZO_ENVIO_MS }),
  maquinas: configuracao.maquinas,
  origemDaTela: configuracao.origemDaTela,
  getAgora: () => new Date(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  writeRegistro,
});
