import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Recusa, checkPr, extendTarefa, hasConflito, parseTarefa, releaseTarefa, takeTarefa } from '../scripts/reservas.mjs';

const corpo = (arquivos, depende = '') => `## Objetivo\nx\n\n## Arquivos\n${arquivos.map((a) => `- \`${a}\``).join('\n')}\n\n## Depende de\n${depende}\n`;

function createFalso(issues) {
  let reservas = [];
  let versao = 0;
  const pausa = () => new Promise((continuar) => setTimeout(continuar, Math.random() * 3));
  return {
    espera: 1,
    get reservas() {
      return reservas;
    },
    getIssue: async (numero) => ({ aberta: true, responsaveis: [], corpo: '', ...issues[numero] }),
    async readReservas() {
      const foto = { reservas: structuredClone(reservas), versao };
      await pausa();
      return foto;
    },
    async writeReservas(novas, esperada) {
      await pausa();
      if (esperada !== versao) return false;
      reservas = novas;
      versao += 1;
      return true;
    },
  };
}

const take = (falso, tarefa, pessoa) => takeTarefa(falso, { tarefa, pessoa, agora: '2026-12-28T00:00:00Z' });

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
  for (let rodada = 0; rodada < 30; rodada += 1) {
    const falso = createFalso({ 1: { corpo: corpo(['api/src/a.ts']) }, 2: { corpo: corpo(['api/']) } });
    const resultados = await Promise.allSettled([take(falso, 1, 'ana'), take(falso, 2, 'bia')]);
    assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
    assert.match(resultados.find((r) => r.status === 'rejected').reason.message, /Arquivo em uso/);
    assert.equal(falso.reservas.length, 1);
  }
});

test('dois agentes ao mesmo tempo em arquivos diferentes: os dois conseguem', async () => {
  const falso = createFalso({ 1: { corpo: corpo(['api/']) }, 2: { corpo: corpo(['web/']) } });
  await Promise.all([take(falso, 1, 'ana'), take(falso, 2, 'bia')]);
  assert.equal(falso.reservas.length, 2);
});

test('a mesma tarefa não é pega duas vezes', async () => {
  const falso = createFalso({ 1: { corpo: corpo(['api/']) } });
  const resultados = await Promise.allSettled([take(falso, 1, 'ana'), take(falso, 1, 'ana')]);
  assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 1);
});

test('recusa tarefa fechada, de outra pessoa, sem arquivos ou com dependência aberta', async () => {
  const falso = createFalso({
    1: { corpo: corpo(['api/']), aberta: false },
    2: { corpo: corpo(['api/']), responsaveis: ['bia'] },
    3: { corpo: 'sem seção' },
    4: { corpo: corpo(['api/'], '#5') },
  });
  for (const tarefa of [1, 2, 3, 4]) await assert.rejects(take(falso, tarefa, 'ana'), Recusa);
  assert.equal(falso.reservas.length, 0);
});

test('ampliar respeita os outros, e soltar libera', async () => {
  const falso = createFalso({ 1: { corpo: corpo(['api/a.ts']) }, 2: { corpo: corpo(['web/']) } });
  await take(falso, 1, 'ana');
  await take(falso, 2, 'bia');
  await assert.rejects(extendTarefa(falso, { tarefa: 1, pessoa: 'ana', arquivos: ['web/b.ts'] }), Recusa);
  await extendTarefa(falso, { tarefa: 1, pessoa: 'ana', arquivos: ['api/b.ts'] });
  await assert.rejects(releaseTarefa(falso, { tarefa: 2, pessoa: 'ana' }), Recusa);
  await releaseTarefa(falso, { tarefa: 2, pessoa: 'bia' });
  await extendTarefa(falso, { tarefa: 1, pessoa: 'ana', arquivos: ['web/b.ts'] });
  assert.deepEqual(falso.reservas[0].arquivos, ['api/a.ts', 'api/b.ts', 'web/b.ts']);
});

test('o PR só passa com arquivos da própria reserva', () => {
  const reservas = [{ tarefa: 1, pessoa: 'ana', arquivos: ['api/'] }];
  const pr = { branch: 'feat/1-login', autor: 'ana', arquivos: ['api/a.ts'] };
  assert.deepEqual(checkPr(reservas, pr), []);
  assert.equal(checkPr(reservas, { ...pr, arquivos: ['api/a.ts', 'web/b.ts'] }).length, 1);
  assert.equal(checkPr(reservas, { ...pr, autor: 'bia' }).length, 1);
  assert.equal(checkPr(reservas, { ...pr, branch: 'login' }).length, 1);
  assert.equal(checkPr([], pr).length, 1);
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
  for (const comando of ['git push', 'git -C . push origin x', 'npm test && git push', 'gh pr create --fill', 'gh pr merge 3', 'npx cdk deploy', 'aws s3 ls', 'node scripts/tarefa.mjs soltar 1', 'PR_BRANCH=feat/1-a node scripts/tarefa.mjs liberar']) {
    assert.equal(bash(comando), 'ask', comando);
  }
  assert.equal(bash('gh pr review 3 --approve'), 'deny');
  for (const comando of ['npm test', 'git status', 'node scripts/tarefa.mjs pegar 1', 'gh pr view 3']) assert.equal(bash(comando), null, comando);
  assert.equal(runGuarda(pasta, 'quebrado').codigo, 2);
});
