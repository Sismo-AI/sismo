import { App, Tags } from 'aws-cdk-lib';
import configuracao from '../cdk.json' with { type: 'json' };
import { REGIAO } from './create-aplicacao.ts';
import { PublicacaoStack } from './publicacao-stack.ts';
import { registerRegrasDeSeguranca } from './register-regras-de-seguranca.ts';

export function createPreparo(conta: string | undefined): { app: App; publicacao: PublicacaoStack } {
  const app = new App({ context: configuracao.context });
  const env = conta ? { account: conta, region: REGIAO } : { region: REGIAO };
  const publicacao = new PublicacaoStack(app, 'sismo-publicacao', { env });
  Tags.of(app).add('projeto', 'sismo');
  registerRegrasDeSeguranca(app);
  return { app, publicacao };
}
