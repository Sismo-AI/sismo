import { InvokeCommand, type LambdaClient } from '@aws-sdk/client-lambda';

export type ClienteLambda = Pick<LambdaClient, 'send'>;

export class FalhaNaFuncao extends Error {}

export async function callFuncao(cliente: ClienteLambda, funcao: string, pedido: object): Promise<unknown> {
  const { FunctionError, Payload } = await cliente.send(new InvokeCommand({ FunctionName: funcao, Payload: JSON.stringify(pedido) }));
  if (FunctionError) throw new FalhaNaFuncao('A função chamada terminou com erro.');
  return Payload?.length ? JSON.parse(new TextDecoder().decode(Payload)) : null;
}
