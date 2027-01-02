import { App, Tags } from 'aws-cdk-lib';
import configuracao from '../cdk.json' with { type: 'json' };
import { HistoricoStack } from './historico-stack.ts';
import { MensagensStack } from './mensagens-stack.ts';
import { registerRegrasDeSeguranca } from './register-regras-de-seguranca.ts';
import { SensorStack } from './sensor-stack.ts';

export const REGIAO = 'us-east-1';

export interface Aplicacao {
  app: App;
  mensagens: MensagensStack;
  historico: HistoricoStack;
  sensor: SensorStack;
}

export function createAplicacao(conta: string | undefined): Aplicacao {
  const app = new App({ context: configuracao.context });
  const env = conta ? { account: conta, region: REGIAO } : { region: REGIAO };
  const mensagens = new MensagensStack(app, 'sismo-mensagens', { env });
  const historico = new HistoricoStack(app, 'sismo-historico', { env });
  const sensor = new SensorStack(app, 'sismo-sensor', { env, historico: historico.tabela, filaAlertas: mensagens.filaAlertas });
  Tags.of(app).add('projeto', 'sismo');
  registerRegrasDeSeguranca(app);
  return { app, mensagens, historico, sensor };
}
