import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Recusa, checkPr, extendTarefa, hasConflito, listReservas, parseTarefa, releaseTarefa, takeTarefa } from '../scripts/reservas.mjs';

const corpo = (arquivos, depende = '') => `## Objetivo\nx\n\n## Arquivos\n${arquivos.map((a) => `- \`${a}\``).join('\n')}\n\n## Depende de\n${depende}\n`;

function createFalso(issues) {
  const pausa = () => new Promise((continuar) => setTimeout(continuar, Math.random() * 3));
  const dados = Object.fromEntries(
    Object.entries(issues).map(([numero, issue]) => [
      numero,
      { numero: Number(numero), corpo: '', aberta: true, tarefa: true, daEquipe: true, responsaveis: [], sinais: [], ...issue },
    ]),
  );
  let proximo = 1;
  return {
    dados,
    wait: pausa,
    async getIssue(numero) {
      await pausa();
      return structuredClone(dados[numero]);
    },
    async listAtribuidas() {
      await pausa();
      return structuredClone(Object.values(dados).filter((issue) => issue.aberta && issue.responsaveis.length > 0));
    },
    async addResponsavel(numero, pessoa) {
      await pausa();
      dados[numero].responsaveis = [...new Set([...dados[numero].responsaveis, pessoa])];
    },
    async removeResponsavel(numero, pessoa) {
      await pausa();
      dados[numero].responsaveis = dados[numero].responsaveis.filter((item) => item !== pessoa);
    },
    async createSinal(numero, pessoa) {
      await pausa();
      const id = proximo++;
      dados[numero].sinais.push({ id, pessoa });
      return id;
    },
    async deleteSinal(id) {
      await pausa();
      for (const issue of Object.values(dados)) issue.sinais = issue.sinais.filter((sinal) => sinal.id !== id);
    },
    async updateCorpo(numero, texto) {
      await pausa();
      dados[numero].corpo = texto;
    },
  };
}

const take = (falso, tarefa, pessoa) => takeTarefa(falso, { tarefa, pessoa });

test('reconhece conflito entre arquivo e pasta', () => {
  assert.equal(hasConflito('api/src/a.ts', 'api/src/a.ts'), true);
  assert.equal(hasConflito('api/', 'api/src/a.ts'), true);
  assert.equal(hasConflito('api/src/a.ts', 'api/src/'), true);
  assert.equal(hasConflito('api', 'api/src/a.ts'), true);
  assert.equal(hasConflito('api/', 'api-v2/a.ts'), false);
  assert.equal(hasConflito('api/a.ts', 'api/b.ts'), false);
});

test('lê arquivos e dependências da issue', () => {
  assert.deepEqual(parseTarefa(corpo(['api/', 'web/a.ts'], '- #3\n- #4')), { arquivos: ['api/', 'web/a.ts'], dependencias: [3, 4] });
  assert.throws(() => parseTarefa(corpo(['../fora'])), Recusa);
  assert.throws(() => parseTarefa(corpo(['api/*.ts'])), Recusa);
});

test('dois agentes ao mesmo tempo no mesmo arquivo: só um consegue', async () => {
  for (let rodada = 0; rodada < 200; rodada += 1) {
    const falso = createFalso({ 1: { corpo: corpo(['api/src/a.ts']) }, 2: { corpo: corpo(['api/']) } });
    const resultados = await Promise.allSettled([take(falso, 1, 'ana'), take(falso, 2, 'bia')]);
    assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(resultados.find((r) => r.status === 'rejected').reason.message, /Arquivo em uso/);
    assert.equal((await listReservas(falso)).length, 1);
    assert.equal(Object.values(falso.dados).flatMap((issue) => issue.responsaveis).length, 1);
  }
});

test('dois agentes ao mesmo tempo em arquivos diferentes: os dois conseguem', async () => {
  const falso = createFalso({ 1: { corpo: corpo(['api/']) }, 2: { corpo: corpo(['web/']) } });
  await Promise.all([take(falso, 1, 'ana'), take(falso, 2, 'bia')]);
  assert.equal((await listReservas(falso)).length, 2);
});

test('a mesma tarefa não é pega duas vezes, nem por dois agentes da mesma pessoa', async () => {
  for (const segunda of ['ana', 'bia']) {
    for (let rodada = 0; rodada < 50; rodada += 1) {
      const falso = createFalso({ 1: { corpo: corpo(['api/']) } });
      const resultados = await Promise.allSettled([take(falso, 1, 'ana'), take(falso, 1, segunda)]);
      assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
      assert.equal((await listReservas(falso)).length, 1);
    }
  }
});

test('recusa tarefa fechada, de outra pessoa, sem arquivos, com dependência aberta ou de fora da equipe', async () => {
  const falso = createFalso({
    1: { corpo: corpo(['api/']), aberta: false },
    2: { corpo: corpo(['api/']), responsaveis: ['bia'] },
    3: { corpo: 'sem seção' },
    4: { corpo: corpo(['api/'], '#5') },
    5: { corpo: corpo(['api/']), daEquipe: false },
    6: { corpo: corpo(['api/']), tarefa: false },
  });
  for (const tarefa of [1, 2, 3, 4, 5, 6]) await assert.rejects(take(falso, tarefa, 'ana'), Recusa);
  assert.equal((await listReservas(falso)).length, 0);
});

test('comentário de quem não é responsável não ocupa a tarefa', async () => {
  const falso = createFalso({ 1: { corpo: corpo(['api/']), sinais: [{ id: 0, pessoa: 'estranho' }] } });
  assert.equal((await take(falso, 1, 'ana')).pessoa, 'ana');
});

test('ampliar respeita os outros, e soltar ou fechar libera', async () => {
  const falso = createFalso({ 1: { corpo: corpo(['api/a.ts']) }, 2: { corpo: corpo(['web/']) }, 3: { corpo: corpo(['api/']) } });
  await take(falso, 1, 'ana');
  await take(falso, 2, 'bia');
  await assert.rejects(extendTarefa(falso, { tarefa: 1, pessoa: 'ana', arquivos: ['web/b.ts'] }), Recusa);
  await assert.rejects(releaseTarefa(falso, { tarefa: 2, pessoa: 'ana' }), Recusa);
  await releaseTarefa(falso, { tarefa: 2, pessoa: 'bia' });
  await extendTarefa(falso, { tarefa: 1, pessoa: 'ana', arquivos: ['web/b.ts'] });
  assert.deepEqual((await listReservas(falso))[0].arquivos.sort(), ['api/a.ts', 'web/b.ts']);
  await assert.rejects(take(falso, 3, 'bia'), Recusa);
  falso.dados[1].aberta = false;
  await take(falso, 3, 'bia');
});

test('o PR só passa com arquivos da própria tarefa', () => {
  const reservas = [{ tarefa: 1, pessoa: 'ana', arquivos: ['api/'] }];
  const pr = { destino: 'develop', mesmoRepositorio: true, branch: 'feat/1-login', autor: 'ana', corpo: 'Closes #1', arquivos: ['api/a.ts'] };
  assert.deepEqual(checkPr(reservas, pr), []);
  assert.equal(checkPr(reservas, { ...pr, arquivos: ['api/a.ts', 'web/b.ts'] }).length, 1);
  assert.equal(checkPr(reservas, { ...pr, autor: 'bia' }).length, 1);
  assert.equal(checkPr(reservas, { ...pr, branch: 'login' }).length, 1);
  assert.equal(checkPr(reservas, { ...pr, corpo: 'Closes #12' }).length, 1);
  assert.equal(checkPr([...reservas, { tarefa: 2, pessoa: 'bia', arquivos: ['api/a.ts'] }], pr).length, 1);
  assert.equal(checkPr([], pr).length, 1);
});

test('a main só recebe PR da develop do próprio repositório', () => {
  const pr = { destino: 'main', mesmoRepositorio: true, branch: 'develop', autor: 'ana', corpo: '', arquivos: ['api/a.ts'] };
  assert.deepEqual(checkPr([], pr), []);
  assert.equal(checkPr([], { ...pr, branch: 'feat/1-login' }).length, 1);
  assert.equal(checkPr([], { ...pr, mesmoRepositorio: false }).length, 1);
  assert.equal(checkPr([], { ...pr, destino: 'outra' }).length, 1);
});

function runGuarda(pasta, entrada) {
  const texto = typeof entrada === 'string' ? entrada : JSON.stringify({ cwd: pasta, ...entrada });
  const saida = spawnSync('node', [join(pasta, '.claude/hooks/guarda.mjs')], { input: texto, encoding: 'utf8' });
  return { codigo: saida.status, decisao: saida.stdout ? JSON.parse(saida.stdout).hookSpecificOutput.permissionDecision : null };
}

test('a guarda bloqueia edição fora da reserva e pede aprovação para publicar', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'sismo-'));
  t.after(() => rmSync(pasta, { recursive: true }));
  cpSync('scripts', join(pasta, 'scripts'), { recursive: true });
  cpSync('.claude/hooks', join(pasta, '.claude/hooks'), { recursive: true });
  const edit = (arquivo) => runGuarda(pasta, { tool_name: 'Edit', tool_input: { file_path: join(pasta, arquivo) } }).decisao;
  const bash = (command) => runGuarda(pasta, { tool_name: 'Bash', tool_input: { command } }).decisao;
  assert.equal(edit('api/a.ts'), 'deny');
  mkdirSync(join(pasta, '.sismo'));
  writeFileSync(join(pasta, '.sismo/tarefa.json'), JSON.stringify({ tarefa: 1, arquivos: ['api/'] }));
  assert.equal(edit('api/novo/a.ts'), null);
  assert.equal(edit('api/../web/a.ts'), 'deny');
  assert.equal(edit('.sismo/tarefa.json'), 'deny');
  assert.equal(runGuarda(pasta, { tool_name: 'Write', tool_input: { file_path: join(tmpdir(), 'fora.txt') } }).decisao, null);
  for (const comando of ['git push', 'git -C . push origin x', 'npm test && git push', 'gh pr create --fill', 'gh pr merge 3', 'npx cdk deploy', 'aws s3 ls', 'node scripts/tarefa.mjs soltar 1']) {
    assert.equal(bash(comando), 'ask', comando);
  }
  assert.equal(bash('gh pr review 3 --approve'), 'deny');
  for (const comando of ['npm test', 'git status', 'node scripts/tarefa.mjs pegar 1', 'gh pr view 3']) assert.equal(bash(comando), null, comando);
  assert.equal(runGuarda(pasta, 'quebrado').codigo, 2);
});
