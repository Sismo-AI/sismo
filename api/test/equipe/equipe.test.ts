import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDependencias, enviar, loginComo } from '../create-dependencias.ts';
import { createAcessoNaMemoria, createEquipeNaMemoria } from './create-equipe-na-memoria.ts';

const LIA = { nome: ' Lia Souza ', email: ' Lia@Exemplo.com ', papel: 'comum' };
const ANA = { usuarioId: 'usu-ana', nome: 'Ana', email: 'ana@exemplo.com', papel: 'administrador' };
const BIA = { usuarioId: 'usu-bia', nome: 'Bia', email: 'bia@exemplo.com', papel: 'comum' };
const foraDoAr = () => Promise.reject(new Error('fora do ar'));

const mudar = (autorId: string, papel: unknown, empresaId?: string): RequestInit => ({
  ...enviar(autorId, { papel }, empresaId),
  method: 'PATCH',
});

const readErro = async (resposta: Response) => [resposta.status, ((await resposta.json()) as { erro: string }).erro];

test('o administrador vê só as contas da própria empresa, sem a de desenvolvedor', async () => {
  const { app } = createDependencias();
  const resposta = await app.request('/equipe', loginComo('usu-ana'));
  assert.deepEqual([resposta.status, await resposta.json()], [200, { contas: [ANA, BIA] }]);
});

test('sem administração, as três rotas respondem 403 e nada muda', async () => {
  const { app, contas, senhas } = createDependencias();
  const antes = structuredClone(contas);
  for (const usuarioId of ['usu-bia', 'usu-dev']) {
    for (const [rota, pedido] of [
      ['/equipe', loginComo(usuarioId)],
      ['/equipe', enviar(usuarioId, LIA)],
      ['/equipe/usu-bia', mudar(usuarioId, 'administrador')],
    ] as const) {
      assert.deepEqual(await readErro(await app.request(rota, pedido)), [403, 'sem_permissao']);
    }
  }
  assert.deepEqual([contas, senhas], [antes, []]);
});

test('cria a conta na empresa de quem pediu e manda a senha temporária por e-mail', async () => {
  const { app, contas, senhas, registros } = createDependencias();
  const resposta = await app.request('/equipe', enviar('usu-ana', { ...LIA, empresaId: 'emp-outra' }));
  const conta = { usuarioId: 'usu-lia', nome: 'Lia Souza', email: 'lia@exemplo.com', papel: 'comum' };
  assert.deepEqual([resposta.status, await resposta.json()], [201, { conta, senhaEnviada: true }]);
  assert.deepEqual(contas.at(-1), { ...conta, empresaId: 'emp-alimentos-ficticia' });
  assert.deepEqual(senhas, ['lia@exemplo.com']);
  assert.deepEqual(registros, [
    { evento: 'conta_criada', empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-lia', papel: 'comum', autorId: 'usu-ana' },
  ]);
});

test('as rotas recusam o papel de desenvolvedor e dados incompletos', async () => {
  const { app, contas, senhas } = createDependencias();
  const antes = structuredClone(contas);
  for (const papel of ['desenvolvedor', 'dono', undefined, ['administrador']]) {
    assert.deepEqual(await readErro(await app.request('/equipe', enviar('usu-ana', { ...LIA, papel }))), [400, 'pedido_invalido']);
    assert.deepEqual(await readErro(await app.request('/equipe/usu-bia', mudar('usu-ana', papel))), [400, 'pedido_invalido']);
  }
  for (const nome of ['', '   ', 'a'.repeat(81), 'Lia\nSouza', '<b>Lia</b>', 7]) {
    const resposta = await app.request('/equipe', enviar('usu-ana', { ...LIA, nome }));
    assert.deepEqual(await readErro(resposta), [400, 'pedido_invalido']);
  }
  for (const email of ['lia', 'lia@', 'lia@exemplo', 'lia @exemplo.com', 'Lia <lia@exemplo.com>', `${'a'.repeat(65)}@exemplo.com`]) {
    assert.deepEqual(await readErro(await app.request('/equipe', enviar('usu-ana', { ...LIA, email }))), [400, 'email_invalido']);
  }
  assert.deepEqual([contas, senhas], [antes, []]);
});

test('e-mail que já tem conta é recusado, nesta ou em outra empresa', async () => {
  const { app, contas, senhas } = createDependencias();
  for (const email of ['bia@exemplo.com', 'caio@exemplo.com', 'dev@exemplo.com']) {
    assert.deepEqual(await readErro(await app.request('/equipe', enviar('usu-ana', { ...LIA, email }))), [409, 'email_em_uso']);
  }
  assert.deepEqual([contas.length, senhas], [5, []]);
});

test('login pendente de outra empresa ou de conta já gravada não entra na equipe nem recebe outra senha', async () => {
  const { contas: base } = createDependencias();
  const { acesso, usuarios, senhas } = createAcessoNaMemoria(base);
  usuarios.set('leo@exemplo.com', { usuarioId: 'usu-leo', empresaId: 'emp-outra', isSenhaPendente: true });
  usuarios.set('sem@exemplo.com', { usuarioId: 'usu-sem', empresaId: null, isSenhaPendente: true });
  usuarios.set('bia@exemplo.com', { usuarioId: 'usu-bia', empresaId: 'emp-alimentos-ficticia', isSenhaPendente: true });
  const { app, contas } = createDependencias({ acesso });
  for (const email of ['leo@exemplo.com', 'sem@exemplo.com', 'bia@exemplo.com']) {
    assert.deepEqual(await readErro(await app.request('/equipe', enviar('usu-ana', { ...LIA, email }))), [409, 'email_em_uso']);
  }
  assert.deepEqual([contas.length, senhas], [5, []]);
});

test('se a tabela falhar depois do login criado, tentar de novo conclui a conta e reenvia a senha', async () => {
  const { dependencias, contas } = createDependencias();
  const { acesso, usuarios, senhas } = createAcessoNaMemoria(contas);
  const equipe = { ...createEquipeNaMemoria(contas), createConta: foraDoAr };
  const falhou = await createDependencias({ acesso, contas: dependencias.contas, equipe }).app.request('/equipe', enviar('usu-ana', LIA));
  assert.deepEqual(await readErro(falhou), [503, 'servico_indisponivel']);
  const { app } = createDependencias({ acesso, contas: dependencias.contas, equipe: createEquipeNaMemoria(contas) });
  assert.equal((await app.request('/equipe', enviar('usu-ana', LIA))).status, 201);
  assert.deepEqual(senhas, ['lia@exemplo.com', 'lia@exemplo.com']);
  assert.equal(contas.filter(({ email }) => email === 'lia@exemplo.com').length, 1);

  usuarios.set('rui@exemplo.com', { usuarioId: 'usu-rui', empresaId: 'emp-alimentos-ficticia', isSenhaPendente: false });
  const semSenha = await app.request('/equipe', enviar('usu-ana', { ...LIA, email: 'rui@exemplo.com' }));
  assert.deepEqual([semSenha.status, ((await semSenha.json()) as { senhaEnviada: boolean }).senhaEnviada], [201, false]);
  assert.equal(senhas.length, 2);
});

test('sem o Cognito, nenhuma conta é gravada, e o e-mail não aparece nos registros', async () => {
  const acesso = { createAcesso: foraDoAr, sendSenha: foraDoAr };
  const { app, contas, registros } = createDependencias({ acesso });
  assert.deepEqual(await readErro(await app.request('/equipe', enviar('usu-ana', LIA))), [503, 'servico_indisponivel']);
  assert.equal(contas.length, 5);
  assert.doesNotMatch(JSON.stringify(registros), /lia@/i);

  const recusado = createDependencias({ acesso: { ...acesso, createAcesso: async () => 'email_recusado' } });
  assert.deepEqual(await readErro(await recusado.app.request('/equipe', enviar('usu-ana', LIA))), [400, 'email_invalido']);
  assert.deepEqual(recusado.registros, [{ evento: 'cognito_recusou_cadastro', empresaId: 'emp-alimentos-ficticia', autorId: 'usu-ana' }]);
});

test('sem o reenvio da senha, a conta não é gravada', async () => {
  const { contas: base } = createDependencias();
  const { acesso, usuarios } = createAcessoNaMemoria(base);
  usuarios.set('lia@exemplo.com', { usuarioId: 'usu-lia', empresaId: 'emp-alimentos-ficticia', isSenhaPendente: true });
  const { app, contas } = createDependencias({ acesso: { ...acesso, sendSenha: foraDoAr } });
  assert.deepEqual(await readErro(await app.request('/equipe', enviar('usu-ana', LIA))), [503, 'servico_indisponivel']);
  assert.equal(contas.length, 5);
});

test('muda o papel, vale na próxima ação e repetir não muda nada', async () => {
  const { app, registros } = createDependencias();
  for (const vez of [1, 2]) {
    const resposta = await app.request('/equipe/usu-bia', mudar('usu-ana', 'administrador'));
    assert.deepEqual([resposta.status, await resposta.json()], [200, { conta: { ...BIA, papel: 'administrador' } }], `vez ${vez}`);
  }
  assert.deepEqual(registros, [
    { evento: 'papel_mudou', empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-bia', papel: 'administrador', autorId: 'usu-ana' },
  ]);
  assert.equal((await app.request('/equipe/usu-ana', mudar('usu-bia', 'comum'))).status, 200);
  assert.deepEqual(await readErro(await app.request('/equipe', loginComo('usu-ana'))), [403, 'sem_permissao']);
});

test('a empresa nunca fica sem administrador, nem com dois se removendo ao mesmo tempo', async () => {
  const { app, contas } = createDependencias();
  assert.deepEqual(await readErro(await app.request('/equipe/usu-ana', mudar('usu-ana', 'comum'))), [409, 'ultimo_administrador']);
  await app.request('/equipe/usu-bia', mudar('usu-ana', 'administrador'));
  const respostas = await Promise.all([
    app.request('/equipe/usu-bia', mudar('usu-ana', 'comum')),
    app.request('/equipe/usu-ana', mudar('usu-bia', 'comum')),
  ]);
  assert.deepEqual(respostas.map(({ status }) => status).toSorted(), [200, 409]);
  const daEmpresa = contas.filter(({ empresaId }) => empresaId === 'emp-alimentos-ficticia');
  assert.equal(daEmpresa.filter(({ papel }) => papel === 'administrador').length, 1);
});

test('conta de outra empresa, de desenvolvedor ou inexistente responde 404', async () => {
  const { app, contas } = createDependencias();
  const antes = structuredClone(contas);
  for (const id of ['usu-caio', 'usu-dev', 'usu-ninguem']) {
    assert.deepEqual(await readErro(await app.request(`/equipe/${id}`, mudar('usu-ana', 'administrador'))), [404, 'nao_encontrado']);
  }
  assert.deepEqual(contas, antes);
});

test('sem a tabela de contas, a lista e a mudança respondem 503', async () => {
  const { dependencias } = createDependencias();
  const semLista = createDependencias({ contas: { ...dependencias.contas, listContas: foraDoAr } });
  assert.deepEqual(await readErro(await semLista.app.request('/equipe', loginComo('usu-ana'))), [503, 'servico_indisponivel']);
  const semEquipe = createDependencias({ equipe: { createConta: foraDoAr, changePapel: foraDoAr } });
  const resposta = await semEquipe.app.request('/equipe/usu-bia', mudar('usu-ana', 'administrador'));
  assert.deepEqual(await readErro(resposta), [503, 'servico_indisponivel']);
});
