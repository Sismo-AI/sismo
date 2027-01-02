import { type DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { PRAZO_ENVIO_MS } from './configuracao.ts';
import type { Alerta, EstadoFalha, EstadoMaquina, RepositorioEstado } from './tipos.ts';

const MESMO_CHAMADO = 'situacao = :falha AND alerta.chamadoId = :chamadoId';

const getChave = ({ empresaId, maquinaId }: Alerta) => ({ empresaId, maquinaId });

async function applyCondicional<T>(gravacao: Promise<T>): Promise<T | null> {
  try {
    return await gravacao;
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'ConditionalCheckFailedException') return null;
    throw erro;
  }
}

export function createRepositorioEstado(cliente: Pick<DynamoDBDocumentClient, 'send'>, tabela: string): RepositorioEstado {
  return {
    async getEstado({ empresaId, maquinaId }) {
      const { Item } = await cliente.send(new GetCommand({ TableName: tabela, Key: { empresaId, maquinaId }, ConsistentRead: true }));
      return Item?.situacao === 'falha' ? toEstadoFalha(Item) : ({ situacao: 'normal' } satisfies EstadoMaquina);
    },

    async openFalha(alerta, { reservaId, instante }) {
      const gravacao = cliente.send(
        new PutCommand({
          TableName: tabela,
          Item: {
            ...getChave(alerta),
            situacao: 'falha',
            alerta,
            alertaEnviado: false,
            envioReservadoAte: instante.getTime() + PRAZO_ENVIO_MS,
            envioReservadoPor: reservaId,
          },
          ConditionExpression: 'attribute_not_exists(empresaId) OR situacao = :normal',
          ExpressionAttributeValues: { ':normal': 'normal' },
        }),
      );
      return (await applyCondicional(gravacao)) !== null;
    },

    async claimEnvio(alerta, { reservaId, instante }) {
      const gravacao = cliente.send(
        new UpdateCommand({
          TableName: tabela,
          Key: getChave(alerta),
          UpdateExpression: 'SET envioReservadoAte = :prazo, envioReservadoPor = :reservaId',
          ConditionExpression: `${MESMO_CHAMADO} AND alertaEnviado = :enviado AND (envioReservadoAte <= :agora OR envioReservadoPor = :reservaId)`,
          ExpressionAttributeValues: {
            ':prazo': instante.getTime() + PRAZO_ENVIO_MS,
            ':agora': instante.getTime(),
            ':reservaId': reservaId,
            ':enviado': false,
            ':falha': 'falha',
            ':chamadoId': alerta.chamadoId,
          },
        }),
      );
      return (await applyCondicional(gravacao)) !== null;
    },

    async releaseEnvio(alerta, { reservaId }) {
      const gravacao = cliente.send(
        new UpdateCommand({
          TableName: tabela,
          Key: getChave(alerta),
          UpdateExpression: 'SET envioReservadoAte = :livre',
          ConditionExpression: `${MESMO_CHAMADO} AND envioReservadoPor = :reservaId`,
          ExpressionAttributeValues: { ':livre': 0, ':reservaId': reservaId, ':falha': 'falha', ':chamadoId': alerta.chamadoId },
        }),
      );
      await applyCondicional(gravacao);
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

function isAlerta(valor: unknown): valor is Alerta {
  if (typeof valor !== 'object' || valor === null) return false;
  const campos = valor as Record<string, unknown>;
  const textos = [campos.alertaId, campos.chamadoId, campos.empresaId, campos.maquinaId, campos.detectadoEm];
  return textos.every((texto) => typeof texto === 'string' && texto !== '') && typeof campos.medida === 'object' && campos.medida !== null;
}

function toEstadoFalha({ alerta, alertaEnviado }: Record<string, unknown>): EstadoFalha {
  if (!isAlerta(alerta)) throw new Error('O estado gravado da máquina está sem um alerta válido.');
  return { situacao: 'falha', alerta, alertaEnviado: alertaEnviado === true };
}
