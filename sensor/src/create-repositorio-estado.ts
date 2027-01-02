import {
  type DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { PRAZO_ENVIO_MS } from './configuracao.ts';
import type { Alerta, EstadoFalha, EstadoMaquina, EtapaChamado, LeitorEstado, RepositorioEstado } from './tipos.ts';

const MESMO_CHAMADO = 'situacao = :falha AND alerta.chamadoId = :chamadoId';

const RECUSAS_ESPERADAS = ['None', 'ConditionalCheckFailed', 'TransactionConflict'];

type Cliente = Pick<DynamoDBDocumentClient, 'send'>;

const getChave = ({ empresaId, maquinaId }: Alerta) => ({ empresaId, maquinaId });

async function applyCondicional(gravacao: Promise<unknown>, recusas = ['ConditionalCheckFailedException']): Promise<boolean> {
  try {
    await gravacao;
    return true;
  } catch (erro) {
    if (erro instanceof Error && recusas.includes(erro.name)) return false;
    throw erro;
  }
}

function isTransacaoRecusada(erro: unknown): boolean {
  if (!(erro instanceof Error) || erro.name !== 'TransactionCanceledException') return false;
  const { CancellationReasons: motivos } = erro as Error & { CancellationReasons?: { Code?: string }[] };
  return !!motivos?.length && motivos.every(({ Code }) => RECUSAS_ESPERADAS.includes(Code ?? ''));
}

async function applyTransacao(cliente: Cliente, gravacoes: TransactWriteCommandInput['TransactItems']): Promise<boolean> {
  try {
    await cliente.send(new TransactWriteCommand({ TransactItems: gravacoes }));
    return true;
  } catch (erro) {
    if (isTransacaoRecusada(erro)) return false;
    throw erro;
  }
}

const createGravacaoEtapa = (tabela: string, etapa: EtapaChamado) => ({
  Put: {
    TableName: tabela,
    Item: { ...etapa, ordem: `${etapa.chamadoId}#${etapa.instante}#${etapa.eventoId}` },
    ConditionExpression: 'attribute_not_exists(empresaId)',
  },
});

export function createLeitorEstado(cliente: Cliente, tabela: string): LeitorEstado {
  return {
    async getEstado({ empresaId, maquinaId }) {
      const { Item } = await cliente.send(new GetCommand({ TableName: tabela, Key: { empresaId, maquinaId }, ConsistentRead: true }));
      return Item?.situacao === 'falha' ? toEstadoFalha(Item) : ({ situacao: 'normal' } satisfies EstadoMaquina);
    },
  };
}

export function createRepositorioEstado(cliente: Cliente, tabelas: { estado: string; historico: string }): RepositorioEstado {
  const tabela = tabelas.estado;
  return {
    ...createLeitorEstado(cliente, tabela),

    openFalha: (alerta, { reservaId, instante }, etapa) =>
      applyTransacao(cliente, [
        {
          Put: {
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
          },
        },
        createGravacaoEtapa(tabelas.historico, etapa),
      ]),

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
      return applyCondicional(gravacao, ['ConditionalCheckFailedException', 'TransactionConflictException']);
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
      return applyCondicional(gravacao);
    },

    closeFalha: ({ alerta, alertaEnviado }, etapa) =>
      applyTransacao(cliente, [
        {
          Put: {
            TableName: tabela,
            Item: { ...getChave(alerta), situacao: 'normal' },
            ConditionExpression: `${MESMO_CHAMADO} AND alertaEnviado = :enviado`,
            ExpressionAttributeValues: { ':falha': 'falha', ':chamadoId': alerta.chamadoId, ':enviado': alertaEnviado },
          },
        },
        createGravacaoEtapa(tabelas.historico, etapa),
      ]),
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
