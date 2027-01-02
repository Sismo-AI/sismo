import { CfnOutput, Stack, type StackProps, Validations } from 'aws-cdk-lib';
import { CfnApp, CfnBranch } from 'aws-cdk-lib/aws-amplify';
import { AccountRootPrincipal, PolicyStatement, Role } from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { PAPEL_ENVIO_DA_TELA, PAPEL_PUBLICACAO } from './papeis.ts';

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

    const quemPublica = this.formatArn({ service: 'iam', region: '', resource: 'role', resourceName: PAPEL_PUBLICACAO });
    const envio = new Role(this, 'Envio', {
      roleName: PAPEL_ENVIO_DA_TELA,
      description: 'Usado pelo workflow de publicacao para enviar a pagina ao Amplify',
      assumedBy: new AccountRootPrincipal().withConditions({ ArnEquals: { 'aws:PrincipalArn': quemPublica } }),
    });
    const branch = this.formatArn({ service: 'amplify', resource: 'apps', resourceName: `${aplicativo.attrAppId}/branches/${BRANCH}` });
    envio.addToPolicy(new PolicyStatement({ actions: ['amplify:CreateDeployment', 'amplify:StartDeployment'], resources: [branch] }));
    envio.addToPolicy(new PolicyStatement({ actions: ['amplify:GetJob', 'amplify:StopJob'], resources: [`${branch}/jobs/*`] }));
    Validations.of(envio).acknowledge({
      id: 'AwsSolutions-IAM5',
      reason: 'O Amplify cria o numero de cada publicacao na hora. O papel so consulta e cancela publicacoes desta branch.',
    });

    new CfnOutput(this, 'TelaUrl', { value: this.origem });
    new CfnOutput(this, 'TelaEnvioPapelArn', { value: envio.roleArn });
    new CfnOutput(this, 'TelaAplicativoId', { value: aplicativo.attrAppId });
  }
}
