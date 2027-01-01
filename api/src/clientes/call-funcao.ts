import { InvokeCommand, type LambdaClient } from '@aws-sdk/client-lambda';

export type ClienteLambda = Pick<LambdaClient, 'send'>;

export class FalhaNaFuncao extends Error {}

type Chamada = { funcao: string; pedido: object; prazoMs: number };

export async function callFuncao(cliente: ClienteLambda, { funcao, pedido, prazoMs }: Chamada): Promise<unknown> {
  const comando = new InvokeCommand({ FunctionName: funcao, Payload: JSON.stringify(pedido) });
  const { FunctionError, Payload } = await cliente.send(comando, { abortSignal: AbortSignal.timeout(prazoMs) });
  if (FunctionError) throw new FalhaNaFuncao('A função chamada terminou com erro.');
  return Payload?.length ? JSON.parse(new TextDecoder().decode(Payload)) : null;
}
