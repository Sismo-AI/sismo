import { type DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { MarcaAviso, RepositorioAvisos } from '../tipos.ts';

type Opcoes = { tabela: string; prazoMs: number };

const toKey = ({ empresaId, usuarioId, momento, avisoId }: MarcaAviso) => ({ empresaId, chave: `${usuarioId}#${momento}#${avisoId}` });

export function createRepositorioAvisos(
  cliente: Pick<DynamoDBDocumentClient, 'send'>,
  { tabela: TableName, prazoMs }: Opcoes,
): RepositorioAvisos {
  const getOpcoes = () => ({ abortSignal: AbortSignal.timeout(prazoMs) });

  return {
    async claimEnvio(marca, agora) {
      try {
        await cliente.send(
          new PutCommand({
            TableName,
            Item: { ...toKey(marca), estado: 'enviando', prazoEm: marca.prazoEm },
            ConditionExpression: 'attribute_not_exists(chave) OR estado = :falhou OR (estado = :enviando AND prazoEm <= :agora)',
            ExpressionAttributeValues: { ':falhou': 'falhou', ':enviando': 'enviando', ':agora': agora },
          }),
          getOpcoes(),
        );
        return 'reservado';
      } catch (erro) {
        if (!(erro instanceof Error) || erro.name !== 'ConditionalCheckFailedException') throw erro;
      }
      const { Item } = await cliente.send(new GetCommand({ TableName, Key: toKey(marca), ConsistentRead: true }), getOpcoes());
      return Item?.estado === 'enviado' ? 'enviado' : 'em_andamento';
    },

    async markEnviado(marca) {
      await cliente.send(
        new UpdateCommand({
          TableName,
          Key: toKey(marca),
          UpdateExpression: 'SET estado = :enviado',
          ExpressionAttributeValues: { ':enviado': 'enviado' },
        }),
        getOpcoes(),
      );
    },

    async markFalhou(marca) {
      await cliente.send(
        new UpdateCommand({
          TableName,
          Key: toKey(marca),
          UpdateExpression: 'SET estado = :falhou',
          ConditionExpression: 'estado = :enviando AND prazoEm = :prazo',
          ExpressionAttributeValues: { ':falhou': 'falhou', ':enviando': 'enviando', ':prazo': marca.prazoEm },
        }),
        getOpcoes(),
      );
    },
  };
}
