import { type Duration, RemovalPolicy, Validations } from 'aws-cdk-lib';
import { type PolicyStatement, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { Architecture, Function as FuncaoLambda, Runtime } from 'aws-cdk-lib/aws-lambda';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';
import { createPacote } from './create-pacote.ts';

export interface DefinicaoFuncao {
  nome: string;
  servico: string;
  entrada: string;
  descricao: string;
  duracaoMaxima: Duration;
  validadeDaChamada?: Duration;
  ambiente: Record<string, string>;
  permissoes: PolicyStatement[];
}

export function createFuncao(scope: Construct, id: string, definicao: DefinicaoFuncao): FuncaoLambda {
  const registros = new LogGroup(scope, `${id}Registros`, {
    logGroupName: `/aws/lambda/${definicao.nome}`,
    retention: RetentionDays.TWO_WEEKS,
    removalPolicy: RemovalPolicy.DESTROY,
  });
  const papel = new Role(scope, `${id}Papel`, { assumedBy: new ServicePrincipal('lambda.amazonaws.com') });
  registros.grantWrite(papel);
  definicao.permissoes.forEach((permissao) => papel.addToPolicy(permissao));

  const funcao = new FuncaoLambda(scope, id, {
    functionName: definicao.nome,
    description: definicao.descricao,
    runtime: Runtime.NODEJS_24_X,
    architecture: Architecture.ARM_64,
    memorySize: 512,
    timeout: definicao.duracaoMaxima,
    code: createPacote(definicao.servico, definicao.entrada),
    handler: 'index.handler',
    environment: definicao.ambiente,
    logGroup: registros,
    role: papel,
    ...(definicao.validadeDaChamada && { retryAttempts: 0, maxEventAge: definicao.validadeDaChamada }),
  });
  Validations.of(funcao).acknowledge({
    id: 'AwsSolutions-L1',
    reason: 'O repositorio usa Node 24 no desenvolvimento e nos testes. A funcao precisa da mesma versao.',
  });
  return funcao;
}
