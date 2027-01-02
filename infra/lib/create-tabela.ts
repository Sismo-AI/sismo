import { RemovalPolicy, Validations } from 'aws-cdk-lib';
import { AttributeType, BillingMode, type StreamViewType, Table } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

export interface DefinicaoTabela {
  particao?: string;
  ordenacao?: string;
  motivoSemCopia: string;
  stream?: StreamViewType;
}

export function createTabela(
  scope: Construct,
  id: string,
  { particao = 'empresaId', ordenacao, motivoSemCopia, stream }: DefinicaoTabela,
): Table {
  const tabela = new Table(scope, id, {
    partitionKey: { name: particao, type: AttributeType.STRING },
    billingMode: BillingMode.PAY_PER_REQUEST,
    removalPolicy: RemovalPolicy.DESTROY,
    ...(ordenacao && { sortKey: { name: ordenacao, type: AttributeType.STRING } }),
    ...(stream && { stream }),
  });
  Validations.of(tabela).acknowledge({ id: 'AwsSolutions-DDB3', reason: motivoSemCopia });
  return tabela;
}
