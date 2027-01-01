import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDependencias, enviar, loginComo, maquina, maquinaDeOutraEmpresa } from '../create-dependencias.ts';
import { createValidador, readContrato } from '../load-contratos.ts';

const isValido = createValidador();
const ROTA = `/autorizacao?maquinaId=${maquina.maquinaId}`;
const pedido = {
  maquinaId: maquina.maquinaId,
  limitePorCompraCentavos: 500_000,
  orcamentoTotalCentavos: 800_000,
  fornecedores: ['forn-rolamentos'],
  validaAte: '2027-01-31T23:59:59Z',
};
const readErro = async (resposta: Response) => [resposta.status, ((await resposta.json()) as { erro: string }).erro];

test('mostra a autorização com gasto e reservado separados', async () => {
  const { app, chamadas } = createDependencias();
  const resposta = await app.request(ROTA, loginComo('usu-bia'));
  assert.equal(resposta.status, 200);
  const { autorizacao, gastos } = (await resposta.json()) as { autorizacao: Record<string, unknown>; gastos: unknown };
  assert.equal(autorizacao.limitePorCompraCentavos, 500_000);
  assert.deepEqual(gastos, { estado: 'disponivel', dados: { gastoCentavos: 350_000, reservadoCentavos: 280_000 } });
  assert.deepEqual(chamadas, [
    { operacao: 'readAutorizacao', pedido: maquina },
    { operacao: 'readSaldo', pedido: { empresaId: maquina.empresaId, autorizacaoId: 'aut-0001' } },
  ]);
  assert.ok(isValido('consulta-maquina', chamadas[0]?.pedido) && isValido('consulta-saldo', chamadas[1]?.pedido));
});

test('máquina sem autorização responde que não há nenhuma', async () => {
  const { dependencias } = createDependencias();
  const { app, chamadas } = createDependencias({
    mandatos: {
      ...dependencias.mandatos,
      readAutorizacao: async () => readContrato('exemplos/autorizacao-da-maquina/valido-sem-autorizacao.json'),
    },
  });
  assert.deepEqual(await (await app.request(ROTA, loginComo('usu-ana'))).json(), { autorizacao: null, gastos: null });
  assert.deepEqual(chamadas, []);
});

test('máquina de outra empresa, inexistente ou não informada responde 404', async () => {
  const { app, chamadas } = createDependencias();
  for (const rota of [`/autorizacao?maquinaId=${maquinaDeOutraEmpresa.maquinaId}`, '/autorizacao?maquinaId=maq-nada', '/autorizacao']) {
    assert.deepEqual(await readErro(await app.request(rota, loginComo('usu-ana'))), [404, 'nao_encontrado'], rota);
  }
  const resposta = await app.request('/autorizacao', enviar('usu-ana', { ...pedido, maquinaId: maquinaDeOutraEmpresa.maquinaId }));
  assert.deepEqual(await readErro(resposta), [404, 'nao_encontrado']);
  assert.deepEqual(chamadas, []);
});

test('autorização de outra empresa devolvida por engano não chega à tela', async () => {
  const { dependencias } = createDependencias();
  const { app } = createDependencias({
    mandatos: {
      ...dependencias.mandatos,
      readAutorizacao: async () => ({ autorizacao: { ...readContrato('exemplos/autorizacao/valido-ativa.json'), empresaId: 'emp-outra' } }),
    },
  });
  assert.deepEqual(await readErro(await app.request(ROTA, loginComo('usu-ana'))), [503, 'servico_indisponivel']);
});

test('pagamentos fora do ar esconde só os gastos', async () => {
  const { dependencias } = createDependencias();
  const { app, registros } = createDependencias({
    pagamentos: { ...dependencias.pagamentos, readSaldo: () => Promise.reject(new Error('fora do ar')) },
  });
  const resposta = (await (await app.request(ROTA, loginComo('usu-ana'))).json()) as { autorizacao: unknown; gastos: unknown };
  assert.ok(resposta.autorizacao);
  assert.deepEqual(resposta.gastos, { estado: 'indisponivel' });
  assert.equal(registros[0]?.operacao, 'saldo');
});

test('administrador cria a autorização com a própria empresa e o nome vindo do cadastro', async () => {
  const { app, chamadas } = createDependencias();
  const corpo = { ...pedido, empresaId: 'emp-outra', usuarioId: 'usu-outro', nome: 'Nome trocado' };
  const resposta = await app.request('/autorizacao', enviar('usu-ana', corpo));
  assert.equal(resposta.status, 201);
  const enviado = chamadas.find(({ operacao }) => operacao === 'createAutorizacao')?.pedido as Record<string, unknown>;
  assert.ok(isValido('pedido-autorizacao', enviado));
  assert.deepEqual([enviado.empresaId, enviado.usuarioId], [maquina.empresaId, 'usu-ana']);
  assert.deepEqual(enviado.fornecedores, [{ fornecedorId: 'forn-rolamentos', nome: 'Rolamentos Fictícia' }]);
});

test('só administrador cria a autorização', async () => {
  const { app, chamadas } = createDependencias();
  for (const usuario of ['usu-bia', 'usu-dev']) {
    assert.deepEqual(await readErro(await app.request('/autorizacao', enviar(usuario, pedido))), [403, 'sem_permissao']);
  }
  assert.deepEqual(chamadas, []);
});

test('limites inválidos são recusados antes de chegar a mandatos', async () => {
  const casos: [Record<string, unknown>, string][] = [
    [{ limitePorCompraCentavos: 800_001 }, 'limite_maior_que_orcamento'],
    [{ fornecedores: [] }, 'sem_fornecedor'],
    [{ validaAte: '2026-12-29T12:10:00Z' }, 'validade_passada'],
    [{ validaAte: '2027-02-31' }, 'pedido_invalido'],
    [{ validaAte: '2027-02-31T00:00:00Z' }, 'pedido_invalido'],
    [{ nota: 'a'.repeat(10_001) }, 'pedido_invalido'],
    [{ limitePorCompraCentavos: 10.5 }, 'pedido_invalido'],
    [{ limitePorCompraCentavos: 0 }, 'pedido_invalido'],
    [{ orcamentoTotalCentavos: '800000' }, 'pedido_invalido'],
    [{ fornecedores: ['forn-desconhecido'] }, 'pedido_invalido'],
  ];
  for (const [mudanca, erro] of casos) {
    const { app, chamadas } = createDependencias();
    assert.deepEqual(await readErro(await app.request('/autorizacao', enviar('usu-ana', { ...pedido, ...mudanca }))), [400, erro], erro);
    assert.ok(!chamadas.some(({ operacao }) => operacao === 'createAutorizacao'), erro);
  }
});

test('limite igual ao orçamento é aceito, e corpo que não é JSON é recusado', async () => {
  const { app } = createDependencias();
  const iguais = await app.request('/autorizacao', enviar('usu-ana', { ...pedido, limitePorCompraCentavos: 800_000 }));
  assert.equal(iguais.status, 201);
  const quebrado = await app.request('/autorizacao', { ...enviar('usu-ana'), body: '{' });
  assert.deepEqual(await readErro(quebrado), [400, 'pedido_invalido']);
});

test('lista os fornecedores sem o endereço de pagamento', async () => {
  const { dependencias } = createDependencias();
  const comEndereco = { fornecedores: [{ fornecedorId: 'forn-rolamentos', nome: 'Rolamentos', payTo: '0x1' }] };
  const { app } = createDependencias({ pagamentos: { ...dependencias.pagamentos, listFornecedores: async () => comEndereco } });
  const resposta = await app.request('/fornecedores', loginComo('usu-bia'));
  assert.deepEqual(await resposta.json(), { fornecedores: [{ fornecedorId: 'forn-rolamentos', nome: 'Rolamentos' }] });
});

test('saldo de outra empresa ou de outra autorização não aparece', async () => {
  const { dependencias } = createDependencias();
  const saldo = readContrato('exemplos/saldo/valido-com-reserva.json');
  for (const troca of [{ empresaId: 'emp-outra' }, { autorizacaoId: 'aut-0009' }]) {
    const { app } = createDependencias({ pagamentos: { ...dependencias.pagamentos, readSaldo: async () => ({ ...saldo, ...troca }) } });
    const resposta = (await (await app.request(ROTA, loginComo('usu-ana'))).json()) as { gastos: unknown };
    assert.deepEqual(resposta.gastos, { estado: 'indisponivel' });
  }
});

test('autorização revogada não aparece, e criação sem ficar ativa não é dada como certa', async () => {
  const { dependencias } = createDependencias();
  const revogada = { ...readContrato('exemplos/autorizacao/valido-ativa.json'), estado: 'revogada' };
  const { app } = createDependencias({
    mandatos: {
      ...dependencias.mandatos,
      readAutorizacao: async () => ({ autorizacao: revogada }),
      createAutorizacao: async () => revogada,
    },
  });
  assert.equal((await app.request(ROTA, loginComo('usu-ana'))).status, 503);
  assert.equal((await app.request('/autorizacao', enviar('usu-ana', pedido))).status, 503);
});
