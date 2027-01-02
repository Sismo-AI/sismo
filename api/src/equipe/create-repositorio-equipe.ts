import { type DynamoDBDocumentClient, TransactWriteCommand, type TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { RepositorioEquipe } from '../tipos.ts';
import { isObjeto } from '../validar.ts';

type Opcoes = { tabela: string; prazoMs: number };
type Itens = NonNullable<TransactWriteCommandInput['TransactItems']>;

const FALHA_DE_CONDICAO = 'ConditionalCheckFailed';
const CONFLITO = 'TransactionConflict';

const toContador = (empresaId: string) => ({ empresaId: `${empresaId}#administradores`, usuarioId: 'total' });

function getMotivos(erro: unknown): unknown[] {
  if (!(erro instanceof Error) || erro.name !== 'TransactionCanceledException') throw erro;
  const motivos = 'CancellationReasons' in erro && Array.isArray(erro.CancellationReasons) ? erro.CancellationReasons : [];
  return motivos.map((motivo) => (isObjeto(motivo) ? motivo.Code : undefined));
}

export function createRepositorioEquipe(
  cliente: Pick<DynamoDBDocumentClient, 'send'>,
  { tabela: TableName, prazoMs }: Opcoes,
): RepositorioEquipe {
  const write = (TransactItems: Itens) =>
    cliente.send(new TransactWriteCommand({ TransactItems }), { abortSignal: AbortSignal.timeout(prazoMs) });
  const changeContador = (empresaId: string, mudanca: 1 | -1): Itens[number] => ({
    Update: {
      TableName,
      Key: toContador(empresaId),
      UpdateExpression: 'ADD quantidade :mudanca',
      ...(mudanca === 1
        ? { ExpressionAttributeValues: { ':mudanca': 1 } }
        : { ConditionExpression: 'quantidade >= :minimo', ExpressionAttributeValues: { ':mudanca': -1, ':minimo': 2 } }),
    },
  });

  return {
    async createConta(conta) {
      const gravar = { Put: { TableName, Item: conta, ConditionExpression: 'attribute_not_exists(usuarioId)' } };
      try {
        await write(conta.papel === 'administrador' ? [gravar, changeContador(conta.empresaId, 1)] : [gravar]);
        return 'criada';
      } catch (erro) {
        if (getMotivos(erro)[0] === FALHA_DE_CONDICAO) return 'ja_existe';
        throw erro;
      }
    },

    async changePapel({ empresaId, usuarioId, papel }) {
      const anterior = papel === 'administrador' ? 'comum' : 'administrador';
      const mudar = {
        Update: {
          TableName,
          Key: { empresaId, usuarioId },
          UpdateExpression: 'SET papel = :novo',
          ConditionExpression: 'papel = :anterior',
          ExpressionAttributeValues: { ':novo': papel, ':anterior': anterior },
        },
      };
      try {
        await write([mudar, changeContador(empresaId, papel === 'administrador' ? 1 : -1)]);
        return 'mudou';
      } catch (erro) {
        const motivos = getMotivos(erro);
        if (motivos[0] === FALHA_DE_CONDICAO || motivos.includes(CONFLITO)) return 'equipe_mudou';
        if (motivos[1] === FALHA_DE_CONDICAO) return 'ultimo_administrador';
        throw erro;
      }
    },
  };
}
