import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import {
  isCenarioDemonstracao,
  type CenarioDemonstracao,
  type RegistroEntrega,
  type RepositorioCenarioDemonstracao,
  type RepositorioEntregas,
} from './tipos.ts';

const CHAVE_CENARIO_DEMONSTRACAO = 'CONFIG#CENARIO_DEMONSTRACAO';

export interface ClienteDocumentoDynamo {
  send(comando: GetCommand | PutCommand | TransactWriteCommand): Promise<{ Item?: Record<string, unknown> }>;
}

export interface RepositorioDynamoVendedor extends RepositorioCenarioDemonstracao, RepositorioEntregas {}

export function buildChavePagamento(identificadorPagamento: string): string {
  return `PAGAMENTO#${identificadorPagamento}`;
}

export function buildChaveComprovante(comprovanteId: string): string {
  return `COMP#${comprovanteId}`;
}

interface RazaoCancelamentoTransacao {
  readonly Code?: unknown;
}

function isConflitoDuplicadoPagamento(erro: unknown): boolean {
  if (typeof erro !== 'object' || erro === null) {
    return false;
  }
  const registroErro = erro as { name?: unknown; CancellationReasons?: unknown };
  if (registroErro.name !== 'TransactionCanceledException') {
    return false;
  }
  if (!Array.isArray(registroErro.CancellationReasons)) {
    return false;
  }
  const razoes = registroErro.CancellationReasons as readonly RazaoCancelamentoTransacao[];
  if (razoes[0]?.Code !== 'ConditionalCheckFailed') {
    return false;
  }
  return razoes.slice(1).every((razao) => razao?.Code === undefined || razao.Code === 'None');
}

export function createRepositorioDynamo(
  nomeTabela: string,
  cliente?: ClienteDocumentoDynamo,
  obterAgora: () => Date = () => new Date(),
): RepositorioDynamoVendedor {
  const tabela = nomeTabela.trim();
  if (tabela.length === 0) {
    throw new Error('Nome da tabela DynamoDB do vendedor não pode ser vazio.');
  }
  const clienteDocumento = cliente ?? DynamoDBDocumentClient.from(new DynamoDBClient({}));

  async function findPorIdentificador(identificadorPagamento: string): Promise<RegistroEntrega | null> {
    const resposta = await clienteDocumento.send(
      new GetCommand({
        TableName: tabela,
        Key: { pk: buildChavePagamento(identificadorPagamento) },
        ConsistentRead: true,
      }),
    );
    const item = resposta.Item;
    if (!item) {
      return null;
    }
    return {
      identificadorPagamento: item.identificadorPagamento as string,
      ofertaId: item.ofertaId as string,
      hashEnvelope: item.hashEnvelope as string,
      entrega: item.entrega as RegistroEntrega['entrega'],
      cabecalhoRespostaPagamento: item.cabecalhoRespostaPagamento as string,
      simulouPerdaConfirmacao: Boolean(item.simulouPerdaConfirmacao),
    };
  }

  return {
    async getCenario(): Promise<CenarioDemonstracao> {
      const resposta = await clienteDocumento.send(
        new GetCommand({
          TableName: tabela,
          Key: { pk: CHAVE_CENARIO_DEMONSTRACAO },
          ConsistentRead: true,
        }),
      );
      const cenario = resposta.Item?.cenario;
      return isCenarioDemonstracao(cenario) ? cenario : 'reparo_concluido';
    },

    async setCenario(cenario: CenarioDemonstracao): Promise<void> {
      await clienteDocumento.send(
        new PutCommand({
          TableName: tabela,
          Item: {
            pk: CHAVE_CENARIO_DEMONSTRACAO,
            cenario,
            atualizadoEm: obterAgora().toISOString(),
          },
        }),
      );
    },

    findPorIdentificador,

    async saveEntrega(registro: RegistroEntrega): Promise<RegistroEntrega> {
      const agoraIso = obterAgora().toISOString();
      try {
        await clienteDocumento.send(
          new TransactWriteCommand({
            TransactItems: [
              {
                Put: {
                  TableName: tabela,
                  Item: {
                    pk: buildChavePagamento(registro.identificadorPagamento),
                    identificadorPagamento: registro.identificadorPagamento,
                    ofertaId: registro.ofertaId,
                    hashEnvelope: registro.hashEnvelope,
                    entrega: registro.entrega,
                    cabecalhoRespostaPagamento: registro.cabecalhoRespostaPagamento,
                    simulouPerdaConfirmacao: registro.simulouPerdaConfirmacao,
                    criadoEm: agoraIso,
                  },
                  ConditionExpression: 'attribute_not_exists(pk)',
                },
              },
              {
                Put: {
                  TableName: tabela,
                  Item: {
                    pk: buildChaveComprovante(registro.entrega.comprovanteId),
                    identificadorPagamento: registro.identificadorPagamento,
                    ofertaId: registro.ofertaId,
                    entrega: registro.entrega,
                    criadoEm: agoraIso,
                  },
                  ConditionExpression: 'attribute_not_exists(pk)',
                },
              },
            ],
          }),
        );
        return { ...registro };
      } catch (erro) {
        if (isConflitoDuplicadoPagamento(erro)) {
          const existente = await findPorIdentificador(registro.identificadorPagamento);
          if (existente) {
            return existente;
          }
        }
        throw erro;
      }
    },
  };
}
