import { type DynamoDBDocumentClient, GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { Conta, Dependencias, Papel, RepositorioContas } from './tipos.ts';

const PAPEIS: Papel[] = ['administrador', 'comum', 'desenvolvedor'];

type Opcoes = { tabela: string; prazoMs: number; writeRegistro: Dependencias['writeRegistro'] };

export function createRepositorioContas(
  cliente: Pick<DynamoDBDocumentClient, 'send'>,
  { tabela, prazoMs, writeRegistro }: Opcoes,
): RepositorioContas {
  return {
    async getConta({ empresaId, usuarioId }) {
      const comando = new GetCommand({ TableName: tabela, Key: { empresaId, usuarioId }, ConsistentRead: true });
      const { Item } = await cliente.send(comando, { abortSignal: AbortSignal.timeout(prazoMs) });
      return Item ? toConta(Item) : null;
    },

    async listContas(empresaId) {
      const opcoes = { abortSignal: AbortSignal.timeout(prazoMs) };
      const itens: Record<string, unknown>[] = [];
      let inicio: Record<string, unknown> | undefined;
      do {
        const comando = new QueryCommand({
          TableName: tabela,
          KeyConditionExpression: 'empresaId = :empresa',
          ExpressionAttributeValues: { ':empresa': empresaId },
          ConsistentRead: true,
          ...(inicio ? { ExclusiveStartKey: inicio } : {}),
        });
        const pagina = await cliente.send(comando, opcoes);
        itens.push(...(pagina.Items ?? []));
        inicio = pagina.LastEvaluatedKey;
      } while (inicio);
      return itens.flatMap((item) => {
        try {
          return [toConta(item)];
        } catch {
          writeRegistro({ evento: 'conta_incompleta', empresaId, usuarioId: item.usuarioId });
          return [];
        }
      });
    },
  };
}

function toConta({ empresaId, usuarioId, nome, email, papel }: Record<string, unknown>): Conta {
  const papelConhecido = PAPEIS.find((item) => item === papel);
  if (!papelConhecido || !isTexto(empresaId) || !isTexto(usuarioId) || !isTexto(nome) || !isTexto(email)) {
    throw new Error('A conta está gravada de forma incompleta.');
  }
  return { empresaId, usuarioId, nome, email, papel: papelConhecido };
}

const isTexto = (valor: unknown): valor is string => typeof valor === 'string' && valor !== '';
