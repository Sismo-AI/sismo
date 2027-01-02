import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import { sendTela } from '../lib/send-tela.ts';

const [aplicativo, pacote] = process.argv.slice(2);
if (!aplicativo || !pacote) throw new Error('Use: node bin/send-tela.ts <aplicativo> <pacote.zip>');

await sendTela(aplicativo, {
  callAmplify: (comando, argumentos) =>
    JSON.parse(execFileSync('aws', ['amplify', comando, ...argumentos, '--output', 'json'], { encoding: 'utf8' })),
  sendPacote: async (endereco) => (await fetch(endereco, { method: 'PUT', body: readFileSync(pacote) })).ok,
  wait: () => setTimeout(5_000),
});
console.log('Tela publicada.');
