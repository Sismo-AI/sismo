import { CfnOutput, DefaultStackSynthesizer, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { Effect, OidcProviderNative, PolicyStatement, Role, WebIdentityPrincipal } from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';
import { PAPEL_ENVIO_DA_TELA, PAPEL_PUBLICACAO } from './papeis.ts';

const EMISSOR = 'token.actions.githubusercontent.com';
const PUBLICO = 'sts.amazonaws.com';
const REPOSITORIO = 'Sismo-AI@374823998/sismo@1515606008';
const PAPEIS_DO_CDK = ['deploy-role', 'file-publishing-role', 'lookup-role'];

const IDENTIDADE_AUTORIZADA = `repo:${REPOSITORIO}:environment:producao`;
const BRANCH_AUTORIZADA = 'refs/heads/main';

export class PublicacaoStack extends Stack {
  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, { ...props, description: 'Sismo: acesso temporario do GitHub Actions para publicar' });

    const github = new OidcProviderNative(this, 'GitHub', {
      url: `https://${EMISSOR}`,
      clientIds: [PUBLICO],
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const papeisQueAssume = [
      ...PAPEIS_DO_CDK.map((nome) => `cdk-${DefaultStackSynthesizer.DEFAULT_QUALIFIER}-${nome}-${this.account}-${this.region}`),
      PAPEL_ENVIO_DA_TELA,
    ];

    const papel = new Role(this, 'Papel', {
      roleName: PAPEL_PUBLICACAO,
      description: 'Usado so pelo workflow de publicacao do Sismo',
      assumedBy: new WebIdentityPrincipal(github.openIdConnectProviderArn, {
        StringEquals: {
          [`${EMISSOR}:aud`]: PUBLICO,
          [`${EMISSOR}:sub`]: IDENTIDADE_AUTORIZADA,
          [`${EMISSOR}:ref`]: BRANCH_AUTORIZADA,
        },
      }),
      maxSessionDuration: Duration.hours(1),
    });

    papel.addToPolicy(
      new PolicyStatement({
        effect: Effect.ALLOW,
        actions: ['sts:AssumeRole'],
        resources: papeisQueAssume.map((resourceName) => this.formatArn({ service: 'iam', region: '', resource: 'role', resourceName })),
      }),
    );

    new CfnOutput(this, 'PapelArn', { value: papel.roleArn });
  }
}
