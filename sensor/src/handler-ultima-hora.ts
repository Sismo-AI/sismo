import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { readVariavel } from './configuracao.ts';
import { createLeitorEstado } from './create-repositorio-estado.ts';
import { readUltimaHora } from './read-ultima-hora.ts';
import type { ResultadoUltimaHora } from './tipos.ts';
import { writeRegistro } from './write-registro.ts';

const dependencias = {
  repositorio: createLeitorEstado(DynamoDBDocumentClient.from(new DynamoDBClient()), readVariavel('ESTADO_TABELA_NOME')),
  getInstante: () => new Date(),
  writeRegistro,
};

export const handler = (pedido: unknown): Promise<ResultadoUltimaHora> => readUltimaHora(pedido, dependencias);
