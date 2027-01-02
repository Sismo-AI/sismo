import { type DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import type { Conta, Papel, RepositorioContas } from './tipos.ts';

const PAPEIS: Papel[] = ['administrador', 'comum', 'desenvolvedor'];

type Opcoes = { tabela: string; prazoMs: number };

export function createRepositorioContas(cliente: Pick<DynamoDBDocumentClient, 'send'>, { tabela, prazoMs }: Opcoes): RepositorioContas {
  return {
    async getConta({ empresaId, usuarioId }) {
      const comando = new GetCommand({ TableName: tabela, Key: { empresaId, usuarioId }, ConsistentRead: true });
      const { Item } = await cliente.send(comando, { abortSignal: AbortSignal.timeout(prazoMs) });
      return Item ? toConta(Item) : null;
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
