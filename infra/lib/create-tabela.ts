import { RemovalPolicy, Validations } from 'aws-cdk-lib';
import { AttributeType, BillingMode, type StreamViewType, Table } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

export interface DefinicaoTabela {
  ordenacao: string;
  motivoSemCopia: string;
  stream?: StreamViewType;
}

export function createTabela(scope: Construct, id: string, { ordenacao, motivoSemCopia, stream }: DefinicaoTabela): Table {
  const tabela = new Table(scope, id, {
    partitionKey: { name: 'empresaId', type: AttributeType.STRING },
    sortKey: { name: ordenacao, type: AttributeType.STRING },
    billingMode: BillingMode.PAY_PER_REQUEST,
    removalPolicy: RemovalPolicy.DESTROY,
    ...(stream && { stream }),
  });
  Validations.of(tabela).acknowledge({ id: 'AwsSolutions-DDB3', reason: motivoSemCopia });
  return tabela;
}
