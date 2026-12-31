import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { type DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { Alerta, EstadoFalha, EstadoMaquina, RepositorioEstado } from './tipos.ts';

const MESMO_CHAMADO = 'situacao = :falha AND alerta.chamadoId = :chamadoId';

const getChave = ({ empresaId, maquinaId }: Alerta) => ({ empresaId, maquinaId });

async function applyCondicional<T>(gravacao: Promise<T>): Promise<T | null> {
  try {
    return await gravacao;
  } catch (erro) {
    if (erro instanceof ConditionalCheckFailedException) return null;
    throw erro;
  }
}

export function createRepositorioEstado(cliente: Pick<DynamoDBDocumentClient, 'send'>, tabela: string): RepositorioEstado {
  return {
    async getEstado({ empresaId, maquinaId }) {
      const { Item } = await cliente.send(new GetCommand({ TableName: tabela, Key: { empresaId, maquinaId }, ConsistentRead: true }));
      return Item?.situacao === 'falha' ? toEstadoFalha(Item) : ({ situacao: 'normal' } satisfies EstadoMaquina);
    },

    async openFalha(alerta) {
      const gravacao = cliente.send(
        new PutCommand({
          TableName: tabela,
          Item: { ...getChave(alerta), situacao: 'falha', alerta, alertaEnviado: false },
          ConditionExpression: 'attribute_not_exists(empresaId) OR situacao = :normal',
          ExpressionAttributeValues: { ':normal': 'normal' },
        }),
      );
      return (await applyCondicional(gravacao)) !== null;
    },

    async confirmEnvio(alerta) {
      const gravacao = cliente.send(
        new UpdateCommand({
          TableName: tabela,
          Key: getChave(alerta),
          UpdateExpression: 'SET alertaEnviado = :enviado',
          ConditionExpression: MESMO_CHAMADO,
          ExpressionAttributeValues: { ':enviado': true, ':falha': 'falha', ':chamadoId': alerta.chamadoId },
        }),
      );
      return (await applyCondicional(gravacao)) !== null;
    },

    async closeFalha(alerta) {
      const gravacao = cliente.send(
        new PutCommand({
          TableName: tabela,
          Item: { ...getChave(alerta), situacao: 'normal' },
          ConditionExpression: MESMO_CHAMADO,
          ExpressionAttributeValues: { ':falha': 'falha', ':chamadoId': alerta.chamadoId },
          ReturnValues: 'ALL_OLD',
        }),
      );
      const resposta = await applyCondicional(gravacao);
      return resposta?.Attributes ? toEstadoFalha(resposta.Attributes) : null;
    },
  };
}

function toEstadoFalha({ alerta, alertaEnviado }: Record<string, unknown>): EstadoFalha {
  return { situacao: 'falha', alerta: alerta as Alerta, alertaEnviado: alertaEnviado === true };
}
