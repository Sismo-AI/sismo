import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { SQSClient } from '@aws-sdk/client-sqs';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { readVariavel } from './configuracao.ts';
import { createFilaAlertas } from './create-fila-alertas.ts';
import { createRepositorioEstado } from './create-repositorio-estado.ts';
import { processComando } from './process-comando.ts';
import type { Dependencias, ResultadoComando } from './tipos.ts';
import { writeRegistro } from './write-registro.ts';

const dependencias: Dependencias = {
  repositorio: createRepositorioEstado(DynamoDBDocumentClient.from(new DynamoDBClient()), {
    estado: readVariavel('ESTADO_TABELA_NOME'),
    historico: readVariavel('HISTORICO_TABELA_NOME'),
  }),
  fila: createFilaAlertas(new SQSClient(), readVariavel('ALERTAS_FILA_URL'), writeRegistro),
  getInstante: () => new Date(),
  createIdentificadores: () => ({ alertaId: `ale-${randomUUID()}`, chamadoId: `cha-${randomUUID()}` }),
  createReservaId: randomUUID,
  writeRegistro,
};

export const handler = (pedido: unknown): Promise<ResultadoComando> => processComando(pedido, dependencias);
