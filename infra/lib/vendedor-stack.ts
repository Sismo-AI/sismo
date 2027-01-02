import { CfnOutput, Duration, Stack, type StackProps, Validations } from 'aws-cdk-lib';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import type { IFunction } from 'aws-cdk-lib/aws-lambda';
import type { Construct } from 'constructs';
import { createEstagio } from './create-estagio.ts';
import { createFuncao } from './create-funcao.ts';
import { createTabela } from './create-tabela.ts';

const ROTAS = [
  { path: '/saude', method: HttpMethod.GET },
  { path: '/ofertas', method: HttpMethod.GET },
  { path: '/ofertas/{ofertaId}', method: HttpMethod.GET },
  { path: '/ofertas/{ofertaId}/comprar', method: HttpMethod.POST },
];

const PAGAMENTO = {
  X402_FACILITADOR_MODO: 'http',
  X402_FACILITADOR_URL: 'https://facilitator.payai.network',
  VENDEDOR_RECEBEDOR_FORN_MANUTENCAO: '0x1111111111111111111111111111111111111111',
  VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS: '0x2222222222222222222222222222222222222222',
};

export class VendedorStack extends Stack {
  readonly cenario: IFunction;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, { ...props, description: 'Sismo: vendedor ficticio que cobra por x402 na rede de teste' });

    const dados = createTabela(this, 'Dados', {
      particao: 'pk',
      motivoSemCopia: 'Entregas ficticias pagas na rede de teste. A spec 02 aceita ficar sem copia de seguranca.',
    });
    const ambiente = { ...PAGAMENTO, VENDEDOR_TABELA_DADOS: dados.tableName };

    const rotas = createFuncao(this, 'Rotas', {
      nome: 'sismo-vendedor',
      servico: 'vendedor',
      entrada: 'src/handler.ts',
      descricao: 'Mostra as ofertas e cobra por x402',
      duracaoMaxima: Duration.seconds(29),
      ambiente: { ...ambiente, VENDEDOR_DEMONSTRACAO_ATIVA: 'false' },
      permissoes: [new PolicyStatement({ actions: ['dynamodb:GetItem', 'dynamodb:PutItem'], resources: [dados.tableArn] })],
    });

    this.cenario = createFuncao(this, 'Cenario', {
      nome: 'sismo-vendedor-cenario',
      servico: 'vendedor',
      entrada: 'src/handler.ts',
      descricao: 'Troca o cenario da demonstracao. So a api chama',
      duracaoMaxima: Duration.seconds(10),
      ambiente: { ...ambiente, VENDEDOR_DEMONSTRACAO_ATIVA: 'true' },
      permissoes: [
        new PolicyStatement({
          actions: ['dynamodb:PutItem'],
          resources: [dados.tableArn],
          conditions: { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['CONFIG#CENARIO_DEMONSTRACAO'] } },
        }),
      ],
    });

    const entrada = new HttpApi(this, 'Entrada', { apiName: 'sismo-vendedor', createDefaultStage: false });
    const integracao = new HttpLambdaIntegration('Rotas', rotas);
    ROTAS.forEach(({ path, method }) => entrada.addRoutes({ path, methods: [method], integration: integracao }));
    Validations.of(entrada).acknowledge({
      id: 'AwsSolutions-APIG4',
      reason: 'O vendedor representa uma loja externa. As ofertas sao publicas, e a compra so sai com o pagamento x402.',
    });
    createEstagio(this, { entrada, porSegundo: 10, pico: 20 });

    new CfnOutput(this, 'VendedorUrl', { value: entrada.apiEndpoint });
  }
}
