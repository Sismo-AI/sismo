import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps, Validations } from 'aws-cdk-lib';
import { AccountRecovery, ClientAttributes, StringAttribute, UserPool, type UserPoolClient } from 'aws-cdk-lib/aws-cognito';
import type { Construct } from 'constructs';

export interface AcessoStackProps extends StackProps {
  origemDaTela: string;
}

export class AcessoStack extends Stack {
  readonly usuarios: UserPool;
  readonly cliente: UserPoolClient;

  constructor(scope: Construct, id: string, { origemDaTela, ...props }: AcessoStackProps) {
    super(scope, id, { ...props, description: 'Sismo: login das pessoas da fabrica' });

    this.usuarios = new UserPool(this, 'Usuarios', {
      selfSignUpEnabled: false,
      signInAliases: { email: true },
      signInCaseSensitive: false,
      customAttributes: { empresaId: new StringAttribute({ mutable: false }) },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(7),
      },
      accountRecovery: AccountRecovery.EMAIL_ONLY,
      userInvitation: {
        emailSubject: 'Seu acesso ao Sismo',
        emailBody: [
          'Olá,<br><br>Você recebeu acesso ao Sismo, uma demonstração com dados fictícios.<br><br>',
          `Entre em: <a href="${origemDaTela}">${origemDaTela}</a><br>`,
          'Usuário: {username}<br>Senha temporária: {####}<br><br>',
          'No primeiro acesso, crie a sua senha. A temporária vale por 7 dias.',
        ].join(''),
      },
      removalPolicy: RemovalPolicy.DESTROY,
    });
    Validations.of(this.usuarios).acknowledge(
      { id: 'AwsSolutions-COG2', reason: 'Demonstracao com dados ficticios e contas criadas so por convite. Sem segundo fator.' },
      { id: 'AwsSolutions-COG8', reason: 'A protecao contra ameacas exige o plano pago Plus. O cadastro aberto esta desligado.' },
    );

    this.cliente = this.usuarios.addClient('Tela', {
      generateSecret: false,
      disableOAuth: true,
      authFlows: { userSrp: true },
      preventUserExistenceErrors: true,
      readAttributes: new ClientAttributes().withStandardAttributes({ email: true }).withCustomAttributes('empresaId'),
      writeAttributes: new ClientAttributes().withStandardAttributes({ locale: true }),
      idTokenValidity: Duration.hours(1),
      accessTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(1),
    });

    new CfnOutput(this, 'UsuariosId', { value: this.usuarios.userPoolId });
    new CfnOutput(this, 'ClienteId', { value: this.cliente.userPoolClientId });
  }
}
