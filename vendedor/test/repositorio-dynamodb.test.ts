import assert from 'node:assert/strict';
import test from 'node:test';
import { GetCommand, PutCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { loadConfig } from '../src/config.ts';
import { createHandlerVendedor } from '../src/handler.ts';
import {
  buildChaveComprovante,
  buildChavePagamento,
  createRepositorioDynamo,
  type ClienteDocumentoDynamo,
} from '../src/repositorio-dynamodb.ts';
import type { RegistroEntrega } from '../src/tipos.ts';

function createClienteDynamoSimulado(): {
  cliente: ClienteDocumentoDynamo;
  itens: Map<string, Record<string, unknown>>;
} {
  const itens = new Map<string, Record<string, unknown>>();
  const cliente: ClienteDocumentoDynamo = {
    async send(comando) {
      if (comando instanceof GetCommand) {
        const pk = String(comando.input.Key?.pk);
        const item = itens.get(pk);
        return item ? { Item: { ...item } } : {};
      }
      if (comando instanceof PutCommand) {
        const item = comando.input.Item as Record<string, unknown>;
        itens.set(String(item.pk), { ...item });
        return {};
      }
      if (comando instanceof TransactWriteCommand) {
        const operacoes = comando.input.TransactItems ?? [];
        const razoes = operacoes.map((op) => {
          const put = op.Put;
          if (!put?.Item) return { Code: 'None' };
          const pk = String(put.Item.pk);
          if (put.ConditionExpression === 'attribute_not_exists(pk)' && itens.has(pk)) {
            return { Code: 'ConditionalCheckFailed' };
          }
          return { Code: 'None' };
        });
        if (razoes.some((razao) => razao.Code !== 'None')) {
          const erro = new Error('Transaction canceled') as Error & { CancellationReasons: Array<{ Code: string }> };
          erro.name = 'TransactionCanceledException';
          erro.CancellationReasons = razoes;
          throw erro;
        }
        for (const op of operacoes) {
          const put = op.Put;
          if (!put?.Item) continue;
          itens.set(String(put.Item.pk), { ...(put.Item as Record<string, unknown>) });
        }
        return {};
      }
      throw new Error('Comando não suportado no teste.');
    },
  };
  return { cliente, itens };
}

const REGISTRO_EXEMPLO: RegistroEntrega = {
  identificadorPagamento: 'pay-ident-0123456789abcdef',
  ofertaId: 'ofe-peca-01',
  hashEnvelope: 'hash-envelope-1',
  entrega: {
    comprovanteId: 'comp-001',
    ofertaId: 'ofe-peca-01',
    fornecedorId: 'forn-rolamentos',
    tipo: 'peca',
    entregueEm: '2026-12-30T10:00:00Z',
    previsaoEntregaEm: '2027-01-01T10:00:00Z',
  },
  cabecalhoRespostaPagamento: 'eyJzdWNjZXNzIjp0cnVlfQ==',
  simulouPerdaConfirmacao: false,
};

test('repositório DynamoDB usa reparo_concluido como padrão e persiste troca de cenário', async () => {
  const { cliente, itens } = createClienteDynamoSimulado();
  const repo = createRepositorioDynamo('tabela-vendedor-teste', cliente, () => new Date('2026-12-30T12:00:00Z'));

  assert.equal(await repo.getCenario(), 'reparo_concluido');

  await repo.setCenario('confirmacao_perdida');
  assert.equal(await repo.getCenario(), 'confirmacao_perdida');
  assert.equal(itens.get('CONFIG#CENARIO_DEMONSTRACAO')?.cenario, 'confirmacao_perdida');
});

test('repositório DynamoDB grava pagamento e comprovante de forma atômica e retorna vencedor em conflito', async () => {
  const { cliente, itens } = createClienteDynamoSimulado();
  const repo = createRepositorioDynamo('tabela-vendedor-teste', cliente, () => new Date('2026-12-30T12:00:00Z'));

  const salvo = await repo.saveEntrega(REGISTRO_EXEMPLO);
  assert.deepEqual(salvo, REGISTRO_EXEMPLO);

  const lido = await repo.findPorIdentificador(REGISTRO_EXEMPLO.identificadorPagamento);
  assert.deepEqual(lido, REGISTRO_EXEMPLO);
  assert.ok(itens.has(buildChavePagamento(REGISTRO_EXEMPLO.identificadorPagamento)));
  assert.ok(itens.has(buildChaveComprovante(REGISTRO_EXEMPLO.entrega.comprovanteId)));

  const tentativaSobrescrita: RegistroEntrega = {
    ...REGISTRO_EXEMPLO,
    hashEnvelope: 'hash-diferente',
    cabecalhoRespostaPagamento: 'outro',
    entrega: {
      ...REGISTRO_EXEMPLO.entrega,
      comprovanteId: 'comp-002',
    },
  };
  const vencedor = await repo.saveEntrega(tentativaSobrescrita);
  assert.equal(vencedor.hashEnvelope, 'hash-envelope-1');
  assert.equal(vencedor.entrega.comprovanteId, 'comp-001');
  assert.equal(vencedor.cabecalhoRespostaPagamento, 'eyJzdWNjZXNzIjp0cnVlfQ==');
});

test('repositório DynamoDB repropaga cancelamento transitório ou colisão exclusiva em comprovante', async () => {
  const criarClienteCancelado = (razoes: Array<{ Code: string }>): ClienteDocumentoDynamo => ({
    async send() {
      const erro = new Error('Transaction canceled') as Error & { CancellationReasons: Array<{ Code: string }> };
      erro.name = 'TransactionCanceledException';
      erro.CancellationReasons = razoes;
      throw erro;
    },
  });

  const repoConflitoTransitorio = createRepositorioDynamo(
    'tabela-vendedor-teste',
    criarClienteCancelado([{ Code: 'TransactionConflict' }, { Code: 'None' }]),
  );
  await assert.rejects(() => repoConflitoTransitorio.saveEntrega(REGISTRO_EXEMPLO), { name: 'TransactionCanceledException' });

  const repoColisaoComprovante = createRepositorioDynamo(
    'tabela-vendedor-teste',
    criarClienteCancelado([{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }]),
  );
  await assert.rejects(() => repoColisaoComprovante.saveEntrega(REGISTRO_EXEMPLO), { name: 'TransactionCanceledException' });

  const repoThrottling = createRepositorioDynamo(
    'tabela-vendedor-teste',
    criarClienteCancelado([{ Code: 'ThrottlingError' }, { Code: 'None' }]),
  );
  await assert.rejects(() => repoThrottling.saveEntrega(REGISTRO_EXEMPLO), { name: 'TransactionCanceledException' });
});

test('repositório DynamoDB preserva primeiro registro sob gravação concorrente', async () => {
  const { cliente } = createClienteDynamoSimulado();
  const repo = createRepositorioDynamo('tabela-vendedor-teste', cliente);

  const segundo: RegistroEntrega = {
    ...REGISTRO_EXEMPLO,
    hashEnvelope: 'hash-concorrente',
    entrega: {
      ...REGISTRO_EXEMPLO.entrega,
      comprovanteId: 'comp-002',
    },
  };

  const [a, b] = await Promise.all([repo.saveEntrega(REGISTRO_EXEMPLO), repo.saveEntrega(segundo)]);
  assert.equal(a.entrega.comprovanteId, b.entrega.comprovanteId);
  const final = await repo.findPorIdentificador(REGISTRO_EXEMPLO.identificadorPagamento);
  assert.deepEqual(final, a);
});

test('repositório DynamoDB propaga erros inesperados e rejeita nome de tabela vazio', async () => {
  assert.throws(() => createRepositorioDynamo('   '));

  const clienteComFalha: ClienteDocumentoDynamo = {
    async send() {
      const erro = new Error('Falha interna');
      erro.name = 'InternalServerError';
      throw erro;
    },
  };
  const repo = createRepositorioDynamo('tabela-vendedor-teste', clienteComFalha);
  await assert.rejects(() => repo.saveEntrega(REGISTRO_EXEMPLO), { name: 'InternalServerError' });
});

test('loadConfig e handler exigem configuração válida e fail-closed', () => {
  const baseRecebedores = {
    VENDEDOR_RECEBEDOR_FORN_MANUTENCAO: '0x1111111111111111111111111111111111111111',
    VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS: '0x2222222222222222222222222222222222222222',
  };

  assert.throws(() => loadConfig({}));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'http', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'http', X402_FACILITADOR_URL: 'ftp://invalido', ...baseRecebedores }));
  assert.throws(() =>
    loadConfig({
      X402_FACILITADOR_MODO: 'http',
      X402_FACILITADOR_URL: 'https://primario.exemplo/facilitator',
      X402_FACILITADOR_URL_SECUNDARIO: 'invalido',
      ...baseRecebedores,
    }),
  );
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', VENDEDOR_PORTA: '0', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', VENDEDOR_PORTA: '65536', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', VENDEDOR_PORTA: 'abc', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', VENDEDOR_PERFIL_LAUDO: 'desconhecido', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', X402_FACILITADOR_TIMEOUT_MS: '0', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', X402_FACILITADOR_TIMEOUT_MS: '-1', ...baseRecebedores }));
  assert.throws(() => loadConfig({ X402_FACILITADOR_MODO: 'memoria', X402_FACILITADOR_TIMEOUT_MS: '1.5', ...baseRecebedores }));
  assert.throws(() =>
    loadConfig({
      X402_FACILITADOR_MODO: 'memoria',
      VENDEDOR_RECEBEDOR_FORN_MANUTENCAO: 'invalido',
      VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS: baseRecebedores.VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS,
    }),
  );

  const configHttpSemTabela = loadConfig({
    X402_FACILITADOR_MODO: 'http',
    X402_FACILITADOR_URL: 'https://x402.org/facilitator',
    ...baseRecebedores,
  });
  assert.throws(() => createHandlerVendedor({ config: configHttpSemTabela }));

  const valida = loadConfig({
    VENDEDOR_TABELA_DADOS: 'sismo-vendedor',
    VENDEDOR_DEMONSTRACAO_ATIVA: 'true',
    VENDEDOR_PORTA: '3005',
    X402_FACILITADOR_MODO: 'http',
    X402_FACILITADOR_URL: 'https://x402.org/facilitator',
    X402_FACILITADOR_TIMEOUT_MS: '4000',
    ...baseRecebedores,
  });
  assert.equal(valida.tabelaDados, 'sismo-vendedor');
  assert.equal(valida.demonstracaoAtiva, true);
  assert.equal(valida.porta, 3005);
  assert.equal(valida.facilitadorModo, 'http');
  assert.equal(valida.facilitadorTimeoutMs, 4000);
});
