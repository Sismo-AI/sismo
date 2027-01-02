import { App, Tags } from 'aws-cdk-lib';
import { MensagensStack } from './mensagens-stack.ts';
import { registerRegrasDeSeguranca } from './register-regras-de-seguranca.ts';

export const REGIAO = 'us-east-1';

export function createAplicacao(conta: string | undefined): { app: App; mensagens: MensagensStack } {
  const app = new App();
  const env = conta ? { account: conta, region: REGIAO } : { region: REGIAO };
  const mensagens = new MensagensStack(app, 'sismo-mensagens', { env });
  Tags.of(app).add('projeto', 'sismo');
  registerRegrasDeSeguranca(app);
  return { app, mensagens };
}
