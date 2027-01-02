import { type DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { ChaveMensagem, MensagemGuardada, RepositorioConversa } from '../tipos.ts';
import { isTexto } from '../validar.ts';

const ESTADOS: MensagemGuardada['estado'][] = ['processando', 'respondida', 'falhou'];

type Opcoes = { tabela: string; prazoMs: number };
type Item = Record<string, unknown>;

const toKey = ({ empresaId, chamadoId, mensagemId }: ChaveMensagem) => ({ empresaId, chave: `${chamadoId}#${mensagemId}` });

function toMensagem(item: Item): MensagemGuardada {
  const { empresaId, chamadoId, mensagemId, maquinaId, usuarioId, autorNome, texto, criadaEm, tentativaEm, resposta } = item;
  const estado = ESTADOS.find((opcao) => opcao === item.estado);
  if (
    !estado ||
    !isTexto(empresaId) ||
    !isTexto(chamadoId) ||
    !isTexto(mensagemId) ||
    !isTexto(maquinaId) ||
    !isTexto(usuarioId) ||
    !isTexto(autorNome) ||
    !isTexto(texto) ||
    !isTexto(criadaEm) ||
    !isTexto(tentativaEm) ||
    (estado === 'respondida' && !isTexto(resposta))
  ) {
    throw new Error('A mensagem está gravada de forma incompleta.');
  }
  const mensagem = { empresaId, chamadoId, mensagemId, maquinaId, usuarioId, autorNome, texto, criadaEm, tentativaEm, estado };
  return isTexto(resposta) ? { ...mensagem, resposta } : mensagem;
}

async function isGravada(gravar: () => Promise<unknown>): Promise<boolean> {
  try {
    await gravar();
    return true;
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'ConditionalCheckFailedException') return false;
    throw erro;
  }
}

export function createRepositorioConversa(
  cliente: Pick<DynamoDBDocumentClient, 'send'>,
  { tabela: TableName, prazoMs }: Opcoes,
): RepositorioConversa {
  const getOpcoes = () => ({ abortSignal: AbortSignal.timeout(prazoMs) });

  return {
    async listMensagens({ empresaId, chamadoId }) {
      const opcoes = getOpcoes();
      const itens: Item[] = [];
      let inicio: Item | undefined;
      do {
        const pagina = await cliente.send(
          new QueryCommand({
            TableName,
            KeyConditionExpression: 'empresaId = :empresa AND begins_with(chave, :chamado)',
            ExpressionAttributeValues: { ':empresa': empresaId, ':chamado': `${chamadoId}#` },
            ConsistentRead: true,
            ...(inicio ? { ExclusiveStartKey: inicio } : {}),
          }),
          opcoes,
        );
        itens.push(...(pagina.Items ?? []));
        inicio = pagina.LastEvaluatedKey;
      } while (inicio);
      return itens.map(toMensagem);
    },

    async getMensagem(chave) {
      const { Item } = await cliente.send(new GetCommand({ TableName, Key: toKey(chave), ConsistentRead: true }), getOpcoes());
      return Item ? toMensagem(Item) : null;
    },

    createMensagem: (mensagem) =>
      isGravada(() =>
        cliente.send(
          new PutCommand({
            TableName,
            Item: { ...mensagem, ...toKey(mensagem) },
            ConditionExpression: 'attribute_not_exists(chave)',
          }),
          getOpcoes(),
        ),
      ),

    restartMensagem: (mensagem, tentativaEm) =>
      isGravada(() =>
        cliente.send(
          new UpdateCommand({
            TableName,
            Key: toKey(mensagem),
            UpdateExpression: 'SET estado = :processando, tentativaEm = :nova',
            ConditionExpression: 'estado = :estado AND tentativaEm = :anterior',
            ExpressionAttributeValues: {
              ':processando': 'processando',
              ':nova': tentativaEm,
              ':estado': mensagem.estado,
              ':anterior': mensagem.tentativaEm,
            },
          }),
          getOpcoes(),
        ),
      ),

    saveResposta: (chave, resposta) =>
      isGravada(() =>
        cliente.send(
          new UpdateCommand({
            TableName,
            Key: toKey(chave),
            UpdateExpression: 'SET estado = :respondida, resposta = :resposta',
            ConditionExpression: 'attribute_exists(chave) AND estado <> :respondida',
            ExpressionAttributeValues: { ':respondida': 'respondida', ':resposta': resposta },
          }),
          getOpcoes(),
        ),
      ),

    markFalhou: ({ tentativaEm, ...chave }) =>
      isGravada(() =>
        cliente.send(
          new UpdateCommand({
            TableName,
            Key: toKey(chave),
            UpdateExpression: 'SET estado = :falhou',
            ConditionExpression: 'estado = :processando AND tentativaEm = :tentativa',
            ExpressionAttributeValues: { ':falhou': 'falhou', ':processando': 'processando', ':tentativa': tentativaEm },
          }),
          getOpcoes(),
        ),
      ),
  };
}
