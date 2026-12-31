import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { readVariavel } from './configuracao.ts';
import { createRepositorioEstado } from './create-repositorio-estado.ts';
import { readMedida } from './read-medida.ts';
import type { ResultadoLeitura } from './tipos.ts';
import { writeRegistro } from './write-registro.ts';

const dependencias = {
  repositorio: createRepositorioEstado(DynamoDBDocumentClient.from(new DynamoDBClient()), readVariavel('ESTADO_TABELA_NOME')),
  getInstante: () => new Date(),
  writeRegistro,
};

export const handler = (pedido: unknown): Promise<ResultadoLeitura> => readMedida(pedido, dependencias);
