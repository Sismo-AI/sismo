import { Duration, RemovalPolicy, Stack, type StackProps, Validations } from 'aws-cdk-lib';
import { AttributeType, BillingMode, Table } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import type { IQueue } from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';
import { createFuncao } from './create-funcao.ts';

export interface SensorStackProps extends StackProps {
  filaAlertas: IQueue;
}

export class SensorStack extends Stack {
  readonly comando: IFunction;
  readonly leitura: IFunction;

  constructor(scope: Construct, id: string, { filaAlertas, ...props }: SensorStackProps) {
    super(scope, id, { ...props, description: 'Sismo: estado da maquina, comandos e leitura do sensor simulado' });

    const estado = new Table(this, 'Estado', {
      partitionKey: { name: 'empresaId', type: AttributeType.STRING },
      sortKey: { name: 'maquinaId', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    Validations.of(estado).acknowledge({
      id: 'AwsSolutions-DDB3',
      reason: 'O estado e simulado e volta ao normal com um comando. A spec 02 aceita ficar sem copia de seguranca.',
    });

    this.comando = createFuncao(this, 'Comando', {
      nome: 'sismo-sensor-comando',
      servico: 'sensor',
      entrada: 'src/handler-comando.ts',
      descricao: 'Simula a falha ou normaliza a maquina. So a api chama',
      duracaoMaxima: Duration.seconds(10),
      ambiente: { ESTADO_TABELA_NOME: estado.tableName, ALERTAS_FILA_URL: filaAlertas.queueUrl },
      permissoes: [
        new PolicyStatement({
          actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:UpdateItem'],
          resources: [estado.tableArn],
        }),
        new PolicyStatement({ actions: ['sqs:SendMessage'], resources: [filaAlertas.queueArn] }),
      ],
    });

    this.leitura = createFuncao(this, 'Leitura', {
      nome: 'sismo-sensor-leitura',
      servico: 'sensor',
      entrada: 'src/handler-leitura.ts',
      descricao: 'Informa a vibracao atual. A api e o agente chamam',
      duracaoMaxima: Duration.seconds(10),
      ambiente: { ESTADO_TABELA_NOME: estado.tableName },
      permissoes: [new PolicyStatement({ actions: ['dynamodb:GetItem'], resources: [estado.tableArn] })],
    });
  }
}
