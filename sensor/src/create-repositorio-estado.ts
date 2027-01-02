import { setTimeout as wait } from 'node:timers/promises';
import {
  type DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { ESPERAS_DISPUTA_MS, PRAZO_ENVIO_MS } from './configuracao.ts';
import type { Alerta, EstadoFalha, EtapaChamado, FalhaEncerrada, LeitorEstado, RepositorioEstado } from './tipos.ts';

const MESMO_CHAMADO = 'situacao = :falha AND alerta.chamadoId = :chamadoId';

const MESMAS_FALHAS = 'attribute_not_exists(empresaId) OR (situacao = :normal AND (attribute_not_exists(falhas) OR falhas = :falhas))';

const MOTIVOS_ESPERADOS = ['None', 'ConditionalCheckFailed', 'TransactionConflict'];

type Cliente = Pick<DynamoDBDocumentClient, 'send'>;

const getChave = ({ empresaId, maquinaId }: Alerta) => ({ empresaId, maquinaId });

const getNome = (erro: unknown): string => (erro instanceof Error ? erro.name : '');

function getMotivos(erro: unknown): string[] {
  if (getNome(erro) !== 'TransactionCanceledException') return [];
  const { CancellationReasons: motivos = [] } = erro as { CancellationReasons?: { Code?: string }[] };
  return motivos.map(({ Code }) => Code ?? '');
}

function isRecusa(erro: unknown): boolean {
  const motivos = getMotivos(erro);
  const isTransacaoRecusada = motivos.includes('ConditionalCheckFailed') && motivos.every((motivo) => MOTIVOS_ESPERADOS.includes(motivo));
  return getNome(erro) === 'ConditionalCheckFailedException' || isTransacaoRecusada;
}

function isDisputa(erro: unknown): boolean {
  const motivos = getMotivos(erro);
  const isTransacaoDisputada = motivos.includes('TransactionConflict') && motivos.every((motivo) => MOTIVOS_ESPERADOS.includes(motivo));
  return getNome(erro) === 'TransactionConflictException' || isTransacaoDisputada;
}

async function applyGravacao(gravar: () => Promise<unknown>, esperas = ESPERAS_DISPUTA_MS): Promise<boolean> {
  try {
    await gravar();
    return true;
  } catch (erro) {
    if (isRecusa(erro)) return false;
    const [espera, ...restantes] = esperas;
    if (!isDisputa(erro) || espera === undefined) throw erro;
    await wait(espera);
    return applyGravacao(gravar, restantes);
  }
}

async function applyOuRecusa(gravar: () => Promise<unknown>): Promise<boolean> {
  try {
    return await applyGravacao(gravar);
  } catch (erro) {
    if (isDisputa(erro)) return false;
    throw erro;
  }
}

const applyTransacao = (cliente: Cliente, gravacoes: TransactWriteCommandInput['TransactItems']): Promise<boolean> =>
  applyOuRecusa(() => cliente.send(new TransactWriteCommand({ TransactItems: gravacoes })));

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
      return Item?.situacao === 'falha' ? toEstadoFalha(Item) : { situacao: 'normal', falhas: toFalhas(Item?.falhas) };
    },
  };
}

export function createRepositorioEstado(cliente: Cliente, tabelas: { estado: string; historico: string }): RepositorioEstado {
  const tabela = tabelas.estado;
  return {
    ...createLeitorEstado(cliente, tabela),

    openFalha: (alerta, { reservaId, instante }, etapa, falhas) =>
      applyTransacao(cliente, [
        {
          Put: {
            TableName: tabela,
            Item: {
              ...getChave(alerta),
              situacao: 'falha',
              alerta,
              alertaEnviado: false,
              falhas,
              envioReservadoAte: instante.getTime() + PRAZO_ENVIO_MS,
              envioReservadoPor: reservaId,
            },
            ConditionExpression: MESMAS_FALHAS,
            ExpressionAttributeValues: { ':normal': 'normal', ':falhas': falhas },
          },
        },
        createGravacaoEtapa(tabelas.historico, etapa),
      ]),

    async claimEnvio(alerta, { reservaId, instante }) {
      const gravacao = new UpdateCommand({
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
      });
      return applyOuRecusa(() => cliente.send(gravacao));
    },

    async releaseEnvio(alerta, { reservaId }) {
      const gravacao = new UpdateCommand({
        TableName: tabela,
        Key: getChave(alerta),
        UpdateExpression: 'SET envioReservadoAte = :livre',
        ConditionExpression: `${MESMO_CHAMADO} AND envioReservadoPor = :reservaId`,
        ExpressionAttributeValues: { ':livre': 0, ':reservaId': reservaId, ':falha': 'falha', ':chamadoId': alerta.chamadoId },
      });
      await applyGravacao(() => cliente.send(gravacao));
    },

    async confirmEnvio(alerta) {
      const gravacao = new UpdateCommand({
        TableName: tabela,
        Key: getChave(alerta),
        UpdateExpression: 'SET alertaEnviado = :enviado',
        ConditionExpression: MESMO_CHAMADO,
        ExpressionAttributeValues: { ':enviado': true, ':falha': 'falha', ':chamadoId': alerta.chamadoId },
      });
      return applyGravacao(() => cliente.send(gravacao));
    },

    closeFalha: ({ alerta, alertaEnviado }, etapa, falhas) =>
      applyTransacao(cliente, [
        {
          Put: {
            TableName: tabela,
            Item: { ...getChave(alerta), situacao: 'normal', falhas },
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

const isInstante = (valor: unknown): boolean => typeof valor === 'string' && !Number.isNaN(Date.parse(valor));

function toFalhas(valor: unknown): FalhaEncerrada[] {
  if (valor === undefined) return [];
  const isValida = (item: unknown): item is FalhaEncerrada =>
    typeof item === 'object' &&
    item !== null &&
    'detectadoEm' in item &&
    'fim' in item &&
    isInstante(item.detectadoEm) &&
    isInstante(item.fim);
  if (!Array.isArray(valor) || !valor.every(isValida)) throw new Error('O estado gravado da máquina tem uma falha encerrada inválida.');
  return valor;
}

function toEstadoFalha({ alerta, alertaEnviado, falhas }: Record<string, unknown>): EstadoFalha {
  if (!isAlerta(alerta)) throw new Error('O estado gravado da máquina está sem um alerta válido.');
  return { situacao: 'falha', alerta, alertaEnviado: alertaEnviado === true, falhas: toFalhas(falhas) };
}
