import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib';
import { CfnApp, CfnBranch } from 'aws-cdk-lib/aws-amplify';
import type { Construct } from 'constructs';

const BRANCH = 'main';
const CAMINHO_QUE_NAO_E_ARQUIVO = '</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>';

export class TelaStack extends Stack {
  readonly origem: string;

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, { ...props, description: 'Sismo: endereco da tela no Amplify' });

    const aplicativo = new CfnApp(this, 'Tela', {
      name: 'sismo',
      platform: 'WEB',
      customRules: [{ source: CAMINHO_QUE_NAO_E_ARQUIVO, target: '/index.html', status: '200' }],
    });
    new CfnBranch(this, 'Branch', { appId: aplicativo.attrAppId, branchName: BRANCH, enableAutoBuild: false });
    this.origem = `https://${BRANCH}.${aplicativo.attrDefaultDomain}`;

    new CfnOutput(this, 'TelaUrl', { value: this.origem });
    new CfnOutput(this, 'TelaAplicativoId', { value: aplicativo.attrAppId });
  }
}
