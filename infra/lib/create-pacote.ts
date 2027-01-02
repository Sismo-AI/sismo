import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Code } from 'aws-cdk-lib/aws-lambda';
import { buildSync } from 'esbuild';

const RAIZ = resolve(import.meta.dirname, '../..');

export function createPacote(servico: string, entrada: string): Code {
  const destino = mkdtempSync(join(tmpdir(), `sismo-${servico}-`));
  buildSync({
    absWorkingDir: join(RAIZ, servico),
    entryPoints: [entrada],
    outfile: join(destino, 'index.js'),
    bundle: true,
    platform: 'node',
    target: 'node24',
    external: ['@aws-sdk/*'],
    logLevel: 'error',
  });
  return Code.fromAsset(destino);
}
