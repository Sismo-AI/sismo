import { RemovalPolicy } from 'aws-cdk-lib';
import { AccessLogFormat } from 'aws-cdk-lib/aws-apigateway';
import { type HttpApi, HttpStage, LogGroupLogDestination } from 'aws-cdk-lib/aws-apigatewayv2';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';

const REGISTRO_DE_ACESSO = {
  pedido: '$context.requestId',
  instante: '$context.requestTime',
  metodo: '$context.httpMethod',
  caminho: '$context.path',
  status: '$context.status',
  recusaDoLogin: '$context.authorizer.error',
  erroDaFuncao: '$context.integrationErrorMessage',
};

export interface DefinicaoEstagio {
  entrada: HttpApi;
  porSegundo: number;
  pico: number;
}

export function createEstagio(scope: Construct, { entrada, porSegundo, pico }: DefinicaoEstagio): HttpStage {
  return new HttpStage(scope, 'Publico', {
    httpApi: entrada,
    stageName: '$default',
    autoDeploy: true,
    throttle: { rateLimit: porSegundo, burstLimit: pico },
    accessLogSettings: {
      destination: new LogGroupLogDestination(
        new LogGroup(scope, 'Acessos', { retention: RetentionDays.TWO_WEEKS, removalPolicy: RemovalPolicy.DESTROY }),
      ),
      format: AccessLogFormat.custom(JSON.stringify(REGISTRO_DE_ACESSO)),
    },
  });
}
