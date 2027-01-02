import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createRepositorioDynamo } from './repositorio-dynamodb.ts';
import { createRepositorioEntregasEmMemoria } from './repositorio-entregas.ts';
import { createRepositorioCenarioEmMemoria } from './simulacao.ts';
import { createFacilitador } from './x402/facilitador.ts';

const config = loadConfig();
const repositorioDynamo = config.tabelaDados ? createRepositorioDynamo(config.tabelaDados) : undefined;
const repositorioCenario = repositorioDynamo ?? createRepositorioCenarioEmMemoria();
const repositorioEntregas = repositorioDynamo ?? createRepositorioEntregasEmMemoria();
const facilitador = createFacilitador({
  modo: config.facilitadorModo,
  urlPrimario: config.facilitadorUrlPrimario,
  urlSecundario: config.facilitadorUrlSecundario,
  timeoutMs: config.facilitadorTimeoutMs,
});

const app = createApp({
  repositorioCenario,
  repositorioEntregas,
  facilitador,
  enderecosRecebedores: config.enderecosRecebedores,
  perfilLaudo: config.perfilLaudo,
});

serve({ fetch: app.fetch, port: config.porta }, (info) => {
  console.log(`Serviço vendedor escutando em http://localhost:${info.port}`);
});
