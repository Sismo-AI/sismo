import { InvokeCommand } from '@aws-sdk/client-lambda';
import type { ServicoChat } from '../tipos.ts';
import type { ClienteLambda } from './call-funcao.ts';

type Opcoes = { funcaoResposta: string; prazoMs: number };

export const createServicoChat = (cliente: ClienteLambda, { funcaoResposta, prazoMs }: Opcoes): ServicoChat => ({
  startResposta: (pedido) =>
    cliente.send(new InvokeCommand({ FunctionName: funcaoResposta, InvocationType: 'Event', Payload: JSON.stringify(pedido) }), {
      abortSignal: AbortSignal.timeout(prazoMs),
    }),
});
