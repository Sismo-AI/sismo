import { unmarshall } from '@aws-sdk/util-dynamodb';
import type { Conta, DependenciasAvisos, MarcaAviso } from '../tipos.ts';
import { isObjeto, isTexto } from '../validar.ts';
import { getTipoErro } from '../write-registro.ts';
import { buildEmail, type Email } from './build-email.ts';
import { selectContas, toAviso, type Aviso } from './to-aviso.ts';

export const PRAZO_ENVIO_MS = 10_000;
export const TRAVA_MS = 20_000;

type Resultado = { batchItemFailures: { itemIdentifier: string }[] };

function readAviso(registro: Record<string, unknown>, { writeRegistro }: DependenciasAvisos): Aviso | null {
  if (registro.eventName !== 'INSERT' || !isObjeto(registro.dynamodb)) return null;
  const { NewImage, SequenceNumber: sequencia } = registro.dynamodb;
  try {
    return toAviso(unmarshall(NewImage as Parameters<typeof unmarshall>[0]));
  } catch (erro) {
    writeRegistro({ evento: 'aviso_ignorado', sequencia, tipo: getTipoErro(erro) });
    return null;
  }
}

async function sendParaConta(aviso: Aviso, email: Email, conta: Conta, dependencias: DependenciasAvisos): Promise<boolean> {
  const { avisos, correio, getAgora, wait, writeRegistro } = dependencias;
  const { momento, avisoId, empresaId, chamadoId } = aviso;
  const registrar = (evento: string, erro: unknown) =>
    writeRegistro({ evento, momento, chamadoId, usuarioId: conta.usuarioId, tipo: getTipoErro(erro) });
  const createMarca = (): MarcaAviso => {
    const prazoEm = new Date(getAgora().getTime() + TRAVA_MS).toISOString();
    return { empresaId, usuarioId: conta.usuarioId, momento, avisoId, prazoEm };
  };
  const reservar = () => avisos.claimEnvio(marca, getAgora().toISOString());
  let marca = createMarca();
  try {
    let situacao = await reservar();
    if (situacao === 'em_andamento') {
      await wait(TRAVA_MS);
      marca = createMarca();
      situacao = await reservar();
    }
    if (situacao === 'enviado') return true;
    if (situacao === 'em_andamento') {
      writeRegistro({ evento: 'aviso_em_andamento', momento, chamadoId, usuarioId: conta.usuarioId });
      return false;
    }
    await correio.sendEmail({ ...email, para: conta.email });
  } catch (erro) {
    registrar('aviso_nao_enviado', erro);
    await avisos.markFalhou(marca).catch((falha: unknown) => registrar('marca_nao_gravada', falha));
    return false;
  }
  await avisos.markEnviado(marca).catch((falha: unknown) => registrar('marca_nao_gravada', falha));
  return true;
}

async function sendAviso(aviso: Aviso, dependencias: DependenciasAvisos): Promise<boolean> {
  const { contas, maquinas, origemDaTela, writeRegistro } = dependencias;
  const { empresaId, maquinaId, momento, chamadoId } = aviso;
  const maquinaNome = maquinas.find((item) => item.empresaId === empresaId && item.maquinaId === maquinaId)?.nome ?? maquinaId;
  const email = buildEmail(aviso, { maquinaNome, origemDaTela });
  try {
    const destinos = selectContas(aviso, await contas.listContas(empresaId));
    if (destinos.length === 0) writeRegistro({ evento: 'aviso_sem_destino', momento, chamadoId });
    let isCompleto = true;
    for (const conta of destinos) isCompleto = (await sendParaConta(aviso, email, conta, dependencias)) && isCompleto;
    return isCompleto;
  } catch (erro) {
    writeRegistro({ evento: 'aviso_nao_enviado', momento, chamadoId, tipo: getTipoErro(erro) });
    return false;
  }
}

export async function sendAvisos(evento: unknown, dependencias: DependenciasAvisos): Promise<Resultado> {
  if (!isObjeto(evento) || !Array.isArray(evento.Records)) throw new Error('O evento não veio do histórico.');
  const batchItemFailures: Resultado['batchItemFailures'] = [];
  for (const registro of evento.Records.filter(isObjeto)) {
    const aviso = readAviso(registro, dependencias);
    if (!aviso || (await sendAviso(aviso, dependencias))) continue;
    const sequencia = isObjeto(registro.dynamodb) ? registro.dynamodb.SequenceNumber : undefined;
    if (!isTexto(sequencia)) throw new Error('O registro do histórico veio sem a sequência.');
    batchItemFailures.push({ itemIdentifier: sequencia });
  }
  return { batchItemFailures };
}
