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

function isErroConflitoCondicional(erro: unknown): boolean {
  if (typeof erro !== 'object' || erro === null) {
    return false;
  }
  const nome = (erro as { name?: unknown }).name;
  return nome === 'TransactionCanceledException' || nome === 'ConditionalCheckFailedException';
}

export function createRepositorioDynamo(
  nomeTabela: string,
  cliente: ClienteDocumentoDynamo = DynamoDBDocumentClient.from(new DynamoDBClient({})),
  obterAgora: () => Date = () => new Date(),
): RepositorioDynamoVendedor {
  const tabela = nomeTabela.trim();
  if (tabela.length === 0) {
    throw new Error('Nome da tabela DynamoDB do vendedor não pode ser vazio.');
  }

  return {
    async getCenario(): Promise<CenarioDemonstracao> {
      const resposta = await cliente.send(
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
      await cliente.send(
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

    async findPorIdentificador(identificadorPagamento: string): Promise<RegistroEntrega | null> {
      const resposta = await cliente.send(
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
    },

    async saveEntrega(registro: RegistroEntrega): Promise<void> {
      const agoraIso = obterAgora().toISOString();
      try {
        await cliente.send(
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
      } catch (erro) {
        if (isErroConflitoCondicional(erro)) {
          return;
        }
        throw erro;
      }
    },
  };
}
