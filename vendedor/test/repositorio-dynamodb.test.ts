import assert from 'node:assert/strict';
import test from 'node:test';
import { GetCommand, PutCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { loadConfig } from '../src/config.ts';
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
        for (const op of operacoes) {
          const put = op.Put;
          if (!put?.Item) continue;
          const pk = String(put.Item.pk);
          if (put.ConditionExpression === 'attribute_not_exists(pk)' && itens.has(pk)) {
            const erro = new Error('Conditional check failed');
            erro.name = 'TransactionCanceledException';
            throw erro;
          }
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

test('repositório DynamoDB grava pagamento e comprovante de forma atômica sem sobrescrever', async () => {
  const { cliente, itens } = createClienteDynamoSimulado();
  const repo = createRepositorioDynamo('tabela-vendedor-teste', cliente, () => new Date('2026-12-30T12:00:00Z'));

  await repo.saveEntrega(REGISTRO_EXEMPLO);

  const lido = await repo.findPorIdentificador(REGISTRO_EXEMPLO.identificadorPagamento);
  assert.deepEqual(lido, REGISTRO_EXEMPLO);
  assert.ok(itens.has(buildChavePagamento(REGISTRO_EXEMPLO.identificadorPagamento)));
  assert.ok(itens.has(buildChaveComprovante(REGISTRO_EXEMPLO.entrega.comprovanteId)));

  const tentativaSobrescrita: RegistroEntrega = {
    ...REGISTRO_EXEMPLO,
    hashEnvelope: 'hash-diferente',
    cabecalhoRespostaPagamento: 'outro',
  };
  await repo.saveEntrega(tentativaSobrescrita);

  const preservado = await repo.findPorIdentificador(REGISTRO_EXEMPLO.identificadorPagamento);
  assert.equal(preservado?.hashEnvelope, 'hash-envelope-1');
  assert.equal(preservado?.cabecalhoRespostaPagamento, 'eyJzdWNjZXNzIjp0cnVlfQ==');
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

  await Promise.all([repo.saveEntrega(REGISTRO_EXEMPLO), repo.saveEntrega(segundo)]);
  const final = await repo.findPorIdentificador(REGISTRO_EXEMPLO.identificadorPagamento);
  assert.ok(final);
  assert.equal(final.identificadorPagamento, REGISTRO_EXEMPLO.identificadorPagamento);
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

test('loadConfig falha explicitamente quando configuração obrigatória está ausente ou inválida', () => {
  assert.throws(() => loadConfig({}));
  assert.throws(() =>
    loadConfig({
      X402_FACILITADOR_MODO: 'http',
      VENDEDOR_RECEBEDOR_FORN_MANUTENCAO: '0x1111111111111111111111111111111111111111',
      VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS: '0x2222222222222222222222222222222222222222',
    }),
  );
  assert.throws(() =>
    loadConfig({
      X402_FACILITADOR_MODO: 'memoria',
      VENDEDOR_RECEBEDOR_FORN_MANUTENCAO: 'invalido',
      VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS: '0x2222222222222222222222222222222222222222',
    }),
  );

  const valida = loadConfig({
    VENDEDOR_DEMONSTRACAO_ATIVA: 'true',
    VENDEDOR_PORTA: '3005',
    X402_FACILITADOR_MODO: 'http',
    X402_FACILITADOR_URL: 'https://x402.org/facilitator',
    X402_FACILITADOR_TIMEOUT_MS: '4000',
    VENDEDOR_RECEBEDOR_FORN_MANUTENCAO: '0x1111111111111111111111111111111111111111',
    VENDEDOR_RECEBEDOR_FORN_ROLAMENTOS: '0x2222222222222222222222222222222222222222',
  });
  assert.equal(valida.demonstracaoAtiva, true);
  assert.equal(valida.porta, 3005);
  assert.equal(valida.facilitadorModo, 'http');
  assert.equal(valida.facilitadorTimeoutMs, 4000);
});
