import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sendTela } from '../lib/send-tela.ts';

const DESTINO = ['--app-id', 'app-1', '--branch-name', 'main'];

function createServicos(estados: string[], pacoteAceito = true) {
  const chamadas: string[][] = [];
  return {
    chamadas,
    callAmplify: (comando: string, argumentos: string[]) => {
      chamadas.push([comando, ...argumentos]);
      if (comando === 'create-deployment') return { jobId: '7', zipUploadUrl: 'https://envio.example.com' };
      if (comando === 'get-job') return { job: { summary: { status: estados.length > 1 ? estados.shift() : estados[0] } } };
      return {};
    },
    sendPacote: async (endereco: string) => {
      chamadas.push(['pacote', endereco]);
      return pacoteAceito;
    },
    wait: async () => {},
  };
}

test('envia o pacote antes de publicar e espera terminar', async () => {
  const servicos = createServicos(['PENDING', 'RUNNING', 'SUCCEED']);
  await sendTela('app-1', servicos);
  const consulta = ['get-job', ...DESTINO, '--job-id', '7'];
  assert.deepEqual(servicos.chamadas, [
    ['create-deployment', ...DESTINO],
    ['pacote', 'https://envio.example.com'],
    ['start-deployment', ...DESTINO, '--job-id', '7'],
    consulta,
    consulta,
    consulta,
  ]);
});

test('não publica se o pacote for recusado e cancela o envio, para não travar o próximo', async () => {
  const servicos = createServicos(['SUCCEED'], false);
  await assert.rejects(sendTela('app-1', servicos), /recusou o pacote/);
  assert.deepEqual(
    servicos.chamadas.map(([chamada]) => chamada),
    ['create-deployment', 'pacote', 'stop-job'],
  );
});

test('mostra o erro original quando o cancelamento também falha', async () => {
  const servicos = createServicos(['SUCCEED'], false);
  const callAmplify = (comando: string, argumentos: string[]) => {
    if (comando === 'stop-job') throw new Error('sem acesso');
    return servicos.callAmplify(comando, argumentos);
  };
  await assert.rejects(sendTela('app-1', { ...servicos, callAmplify }), (erro: Error) => {
    assert.match(erro.message, /Cancele-o no console/);
    assert.match(String(erro.cause), /recusou o pacote/);
    return true;
  });
});

test('avisa quando a publicação falha, é cancelada ou não termina', async () => {
  await assert.rejects(sendTela('app-1', createServicos(['RUNNING', 'FAILED'])), /FAILED/);
  await assert.rejects(sendTela('app-1', createServicos(['CANCELLED'])), /CANCELLED/);
  await assert.rejects(sendTela('app-1', createServicos(['RUNNING'])), /não terminou/);
});

test('para se a resposta do Amplify vier sem o endereço de envio', async () => {
  const servicos = { ...createServicos(['SUCCEED']), callAmplify: () => ({ jobId: '7' }) };
  await assert.rejects(sendTela('app-1', servicos), /zipUploadUrl/);
});
