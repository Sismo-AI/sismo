export interface ServicosDoEnvio {
  callAmplify: (comando: string, argumentos: string[]) => unknown;
  sendPacote: (endereco: string) => Promise<boolean>;
  wait: () => Promise<void>;
}

const CONSULTAS = 60;
const FALHAS = ['FAILED', 'CANCELLED'];

function readTexto(resposta: unknown, ...caminho: string[]): string {
  const valor = caminho.reduce<unknown>((atual, campo) => (atual as Record<string, unknown> | undefined)?.[campo], resposta);
  if (typeof valor !== 'string' || valor === '') throw new Error(`O Amplify não devolveu ${caminho.join('.')}.`);
  return valor;
}

export async function sendTela(aplicativo: string, { callAmplify, sendPacote, wait }: ServicosDoEnvio): Promise<void> {
  const destino = ['--app-id', aplicativo, '--branch-name', 'main'];
  const envio = callAmplify('create-deployment', destino);
  const trabalho = readTexto(envio, 'jobId');
  try {
    if (!(await sendPacote(readTexto(envio, 'zipUploadUrl')))) throw new Error('O Amplify recusou o pacote da tela.');
    callAmplify('start-deployment', [...destino, '--job-id', trabalho]);
  } catch (erro) {
    try {
      callAmplify('stop-job', [...destino, '--job-id', trabalho]);
    } catch {
      throw new Error('O envio da tela falhou e não foi cancelado. Cancele-o no console do Amplify.', { cause: erro });
    }
    throw erro;
  }

  for (let consulta = 0; consulta < CONSULTAS; consulta += 1) {
    const estado = readTexto(callAmplify('get-job', [...destino, '--job-id', trabalho]), 'job', 'summary', 'status');
    if (estado === 'SUCCEED') return;
    if (FALHAS.includes(estado)) throw new Error(`A publicação da tela terminou em ${estado}.`);
    await wait();
  }
  throw new Error('A publicação da tela não terminou em 5 minutos. Confira no console do Amplify.');
}
