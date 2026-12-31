import { SendMessageCommand, type SQSClient } from '@aws-sdk/client-sqs';
import type { FilaAlertas, Registro } from './tipos.ts';
import { getTipoErro } from './write-registro.ts';

export function createFilaAlertas(
  cliente: Pick<SQSClient, 'send'>,
  endereco: string,
  writeRegistro: (registro: Registro) => void,
): FilaAlertas {
  return {
    async sendAlerta(alerta) {
      try {
        await cliente.send(new SendMessageCommand({ QueueUrl: endereco, MessageBody: JSON.stringify(alerta) }));
        return true;
      } catch (erro) {
        writeRegistro({ evento: 'erro_da_fila', chamadoId: alerta.chamadoId, tipo: getTipoErro(erro) });
        return false;
      }
    },
  };
}
