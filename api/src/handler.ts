import { handle } from 'hono/aws-lambda';
import { createDependencias } from './clientes/create-dependencias.ts';
import { readConfiguracao } from './configuracao.ts';
import { createApp } from './create-app.ts';

export const handler = handle(createApp(createDependencias(readConfiguracao(process.env))));
