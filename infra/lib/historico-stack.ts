import { Stack, type StackProps } from 'aws-cdk-lib';
import { type ITable, StreamViewType } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';
import { createTabela } from './create-tabela.ts';

export class HistoricoStack extends Stack {
  readonly tabela: ITable;

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, { ...props, description: 'Sismo: etapas de cada chamado' });
    this.tabela = createTabela(this, 'Historico', {
      ordenacao: 'ordem',
      stream: StreamViewType.NEW_IMAGE,
      motivoSemCopia: 'Os dados sao ficticios. A spec 02 aceita ficar sem copia de seguranca.',
    });
  }
}
