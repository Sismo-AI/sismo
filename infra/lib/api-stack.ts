import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib';
import { CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type { IUserPool, IUserPoolClient } from 'aws-cdk-lib/aws-cognito';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import type { Construct } from 'constructs';
import { createEstagio } from './create-estagio.ts';
import { createFuncao } from './create-funcao.ts';
import { createTabela } from './create-tabela.ts';

const MOTIVO_SEM_COPIA = 'Os dados sao ficticios. A spec 02 aceita ficar sem copia de seguranca.';
const MAQUINA = { empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204', nome: 'Motor M-204' };

export interface ApiStackProps extends StackProps {
  usuarios: IUserPool;
  cliente: IUserPoolClient;
  origemDaTela: string;
  leituraDoSensor: IFunction;
  comandoDoSensor: IFunction;
  cenarioDoVendedor: IFunction;
}

export class ApiStack extends Stack {
  constructor(
    scope: Construct,
    id: string,
    { usuarios, cliente, origemDaTela, leituraDoSensor, comandoDoSensor, cenarioDoVendedor, ...props }: ApiStackProps,
  ) {
    super(scope, id, { ...props, description: 'Sismo: entrada da tela, contas e conversas' });

    const contas = createTabela(this, 'Contas', { ordenacao: 'usuarioId', motivoSemCopia: MOTIVO_SEM_COPIA });
    const conversas = createTabela(this, 'Conversas', { ordenacao: 'chave', motivoSemCopia: MOTIVO_SEM_COPIA });

    const chat = createFuncao(this, 'Chat', {
      nome: 'sismo-api-chat',
      servico: 'api',
      entrada: 'src/handler-chat.ts',
      descricao: 'Pede a resposta do chat ao agente. So a api chama',
      duracaoMaxima: Duration.seconds(110),
      validadeDaChamada: Duration.seconds(60),
      ambiente: { CONVERSAS_TABELA_NOME: conversas.tableName },
      permissoes: [new PolicyStatement({ actions: ['dynamodb:Query', 'dynamodb:UpdateItem'], resources: [conversas.tableArn] })],
    });

    const rotas = createFuncao(this, 'Rotas', {
      nome: 'sismo-api',
      servico: 'api',
      entrada: 'src/handler.ts',
      descricao: 'Atende a tela. Confere o login em toda rota',
      duracaoMaxima: Duration.seconds(29),
      ambiente: {
        COGNITO_USER_POOL_ID: usuarios.userPoolId,
        COGNITO_CLIENT_ID: cliente.userPoolClientId,
        CONTAS_TABELA_NOME: contas.tableName,
        CONVERSAS_TABELA_NOME: conversas.tableName,
        SENSOR_LEITURA_FUNCAO_NOME: leituraDoSensor.functionName,
        CHAT_RESPOSTA_FUNCAO_NOME: chat.functionName,
        TELA_ORIGEM: origemDaTela,
        MAQUINAS: JSON.stringify([MAQUINA]),
        DEMONSTRACAO_MAQUINA_ID: MAQUINA.maquinaId,
        SENSOR_COMANDO_FUNCAO_NOME: comandoDoSensor.functionName,
        VENDEDOR_CENARIO_FUNCAO_NOME: cenarioDoVendedor.functionName,
      },
      permissoes: [
        new PolicyStatement({
          actions: ['dynamodb:GetItem', 'dynamodb:PutItem', 'dynamodb:Query', 'dynamodb:UpdateItem'],
          resources: [contas.tableArn, conversas.tableArn],
        }),
        new PolicyStatement({ actions: ['cognito-idp:AdminCreateUser', 'cognito-idp:AdminGetUser'], resources: [usuarios.userPoolArn] }),
        new PolicyStatement({
          actions: ['lambda:InvokeFunction'],
          resources: [leituraDoSensor, comandoDoSensor, cenarioDoVendedor, chat].map(({ functionArn }) => functionArn),
        }),
      ],
    });

    const entrada = new HttpApi(this, 'Entrada', {
      apiName: 'sismo',
      createDefaultStage: false,
      corsPreflight: {
        allowOrigins: [origemDaTela],
        allowHeaders: ['authorization', 'content-type'],
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.PATCH],
      },
    });
    entrada.addRoutes({
      path: '/{proxy+}',
      methods: [HttpMethod.GET, HttpMethod.POST, HttpMethod.PATCH],
      integration: new HttpLambdaIntegration('Rotas', rotas),
      authorizer: new HttpJwtAuthorizer('Login', `https://cognito-idp.${this.region}.amazonaws.com/${usuarios.userPoolId}`, {
        jwtAudience: [cliente.userPoolClientId],
      }),
    });
    createEstagio(this, { entrada, porSegundo: 20, pico: 40 });

    new CfnOutput(this, 'ApiUrl', { value: entrada.apiEndpoint });
    new CfnOutput(this, 'ContasTabela', { value: contas.tableName });
  }
}
