import { sendAvisos } from './avisos/send-avisos.ts';
import { createDependenciasAvisos } from './clientes/create-dependencias.ts';
import { readConfiguracaoAvisos } from './configuracao.ts';

const dependencias = createDependenciasAvisos(readConfiguracaoAvisos(process.env));

export const handler = (evento: unknown) => sendAvisos(evento, dependencias);
