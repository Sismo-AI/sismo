import { App, Tags } from 'aws-cdk-lib';
import configuracao from '../cdk.json' with { type: 'json' };
import { AcessoStack } from './acesso-stack.ts';
import { ApiStack } from './api-stack.ts';
import { HistoricoStack } from './historico-stack.ts';
import { MensagensStack } from './mensagens-stack.ts';
import { registerRegrasDeSeguranca } from './register-regras-de-seguranca.ts';
import { SensorStack } from './sensor-stack.ts';
import { TelaStack } from './tela-stack.ts';
import { VendedorStack } from './vendedor-stack.ts';

export const REGIAO = 'us-east-1';

export interface Aplicacao {
  app: App;
  mensagens: MensagensStack;
  historico: HistoricoStack;
  sensor: SensorStack;
  tela: TelaStack;
  acesso: AcessoStack;
  api: ApiStack;
  vendedor: VendedorStack;
}

export function createAplicacao(conta: string | undefined): Aplicacao {
  const app = new App({ context: configuracao.context });
  const env = conta ? { account: conta, region: REGIAO } : { region: REGIAO };
  const mensagens = new MensagensStack(app, 'sismo-mensagens', { env });
  const historico = new HistoricoStack(app, 'sismo-historico', { env });
  const sensor = new SensorStack(app, 'sismo-sensor', { env, historico: historico.tabela, filaAlertas: mensagens.filaAlertas });
  const tela = new TelaStack(app, 'sismo-tela', { env });
  const acesso = new AcessoStack(app, 'sismo-acesso', { env, origemDaTela: tela.origem });
  const vendedor = new VendedorStack(app, 'sismo-vendedor', { env });
  const api = new ApiStack(app, 'sismo-api', {
    env,
    usuarios: acesso.usuarios,
    cliente: acesso.cliente,
    origemDaTela: tela.origem,
    leituraDoSensor: sensor.leitura,
    comandoDoSensor: sensor.comando,
    cenarioDoVendedor: vendedor.cenario,
  });
  Tags.of(app).add('projeto', 'sismo');
  registerRegrasDeSeguranca(app);
  return { app, mensagens, historico, sensor, tela, acesso, api, vendedor };
}
