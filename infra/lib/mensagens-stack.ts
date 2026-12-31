import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { Queue, QueueEncryption } from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';

export const DURACAO_MAXIMA_DO_LEITOR = Duration.minutes(5);
export const TENTATIVAS_ANTES_DA_FALHA = 3;

export class MensagensStack extends Stack {
  readonly filaAlertas: Queue;
  readonly filaFalhas: Queue;

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, { ...props, description: 'Sismo: fila que leva o alerta do sensor ao agente' });

    this.filaFalhas = new Queue(this, 'AlertasComFalha', {
      encryption: QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
      retentionPeriod: Duration.days(14),
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.filaAlertas = new Queue(this, 'Alertas', {
      encryption: QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
      visibilityTimeout: DURACAO_MAXIMA_DO_LEITOR.plus(Duration.minutes(1)),
      retentionPeriod: Duration.days(4),
      deadLetterQueue: { queue: this.filaFalhas, maxReceiveCount: TENTATIVAS_ANTES_DA_FALHA },
      removalPolicy: RemovalPolicy.DESTROY,
    });

    new CfnOutput(this, 'FilaAlertasUrl', { value: this.filaAlertas.queueUrl });
    new CfnOutput(this, 'FilaFalhasUrl', { value: this.filaFalhas.queueUrl });
  }
}
