import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle, type LambdaEvent } from 'hono/aws-lambda';
import { SERVICOS_NAO_LIGADOS } from '../src/clientes/servicos-nao-ligados.ts';
import { createDependencias, loginComo, MAQUINAS, ORIGEM } from './create-dependencias.ts';

const createEvento = (metodo: string, rawPath: string, headers: Record<string, string> = {}) =>
  ({
    version: '2.0',
    routeKey: '$default',
    rawPath,
    rawQueryString: '',
    headers: { host: 'api.exemplo', origin: ORIGEM, ...headers },
    requestContext: { http: { method: metodo, path: rawPath }, domainName: 'api.exemplo', stage: '$default' },
    isBase64Encoded: false,
  }) as unknown as LambdaEvent;

const definirAmbiente = (ambiente: Record<string, string>) => Object.assign(process.env, ambiente);

test('sem configuração, a função não sobe e diz o que falta', async () => {
  await assert.rejects(import('../src/handler.ts?sem-configuracao' as string), /Configure as variáveis de ambiente: COGNITO_USER_POOL_ID/);
});

test('o pedido da AWS passa pela api real: sem token é recusado, e só a tela configurada é aceita', async () => {
  definirAmbiente({
    AWS_REGION: 'us-east-1',
    COGNITO_USER_POOL_ID: 'us-east-1_teste',
    COGNITO_CLIENT_ID: 'cliente',
    CONTAS_TABELA_NOME: 'contas',
    SENSOR_LEITURA_FUNCAO_NOME: 'sensor-leitura',
    CONVERSAS_TABELA_NOME: 'conversas',
    CHAT_RESPOSTA_FUNCAO_NOME: 'chat-resposta',
    TELA_ORIGEM: ORIGEM,
    MAQUINAS: JSON.stringify(MAQUINAS),
  });
  const { handler } = await import('../src/handler.ts');
  const pedidos: Record<string, string>[] = [{}, { authorization: 'Bearer a.b.c' }];
  for (const headers of pedidos) {
    const resposta = await handler(createEvento('GET', '/painel', headers));
    assert.equal(resposta.statusCode, 401);
    assert.equal((JSON.parse(resposta.body) as { erro: string }).erro, 'token_invalido');
    assert.equal(resposta.headers?.['access-control-allow-origin'], ORIGEM);
  }
  const previa = await handler(createEvento('OPTIONS', '/painel', { 'access-control-request-method': 'GET' }));
  assert.equal(previa.statusCode, 204);
});

test('com token válido, o pedido da AWS devolve a conta', async () => {
  const handler = handle(createDependencias().app);
  const { Authorization } = loginComo('usu-ana').headers;
  const resposta = await handler(createEvento('GET', '/conta', { authorization: Authorization }));
  assert.equal(resposta.statusCode, 200);
  assert.equal((JSON.parse(resposta.body) as { papel: string }).papel, 'administrador');
});

test('serviço ainda não ligado aparece como indisponível, e o painel continua com a leitura', async () => {
  const { app } = createDependencias(SERVICOS_NAO_LIGADOS);
  const painel = await app.request('/painel', loginComo('usu-ana'));
  const { maquinas } = (await painel.json()) as { maquinas: { leitura: { estado: string }; chamado: { estado: string } }[] };
  assert.deepEqual([maquinas[0]?.leitura.estado, maquinas[0]?.chamado.estado], ['disponivel', 'indisponivel']);
  for (const rota of ['/chamados', '/aprovacoes', '/autorizacao?maquinaId=maq-m204']) {
    assert.equal((await app.request(rota, loginComo('usu-ana'))).status, 503, rota);
  }
});
