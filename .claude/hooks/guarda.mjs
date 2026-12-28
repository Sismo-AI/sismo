import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { isCoberto } from '../../scripts/reservas.mjs';

const PROIBIDOS = [/\bgh\b[^;&|\n]*\bpr\s+review\b/, /\bgh\s+api\b[^;&|\n]*(\/reviews\b|pending_deployments|graphql)/];
const PUBLICACOES = [
  /\bgit\b[^;&|\n]*\bpush\b/,
  /\bgh\b[^;&|\n]*\bpr\s+(create|merge|ready|close|reopen|update-branch)\b/,
  /\bgh\b[^;&|\n]*\b(release|repo|secret|variable|ruleset|run|workflow)\s+(create|delete|edit|set|run|rerun|sync)\b/,
  /\bgh\s+api\b[^;&|\n]*(\s-X|--method|\s-f\b|\s-F\b|--field|--raw-field|--input)/,
  /\b(cdk|sam|amplify)\b[^;&|\n]*\b(deploy|destroy|publish|bootstrap)\b/,
  /\bnpm\b[^;&|\n]*\b(deploy|destroy|publish)/,
  /(^|[\s;&|(])aws\s/,
  /\btarefa\.mjs\s+(soltar|iniciar|liberar)\b/,
  /\bapply-ruleset\.sh\b/,
];

function decide(permissionDecision, permissionDecisionReason) {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }));
}

function resolveReal(caminho) {
  let existente = caminho;
  const resto = [];
  while (!existsSync(existente)) {
    resto.unshift(basename(existente));
    existente = dirname(existente);
  }
  return join(realpathSync(existente), ...resto);
}

function getRaiz(caminho) {
  let pasta = dirname(caminho);
  while (!existsSync(join(pasta, 'scripts', 'tarefa.mjs'))) {
    if (dirname(pasta) === pasta) return null;
    pasta = dirname(pasta);
  }
  return pasta;
}

function checkEdicao(caminho) {
  const raiz = getRaiz(caminho);
  if (!raiz) return;
  const arquivo = relative(raiz, caminho).split(sep).join('/');
  if (arquivo.startsWith('.sismo/')) return decide('deny', 'A reserva só muda pelo comando scripts/tarefa.mjs.');
  const local = join(raiz, '.sismo', 'tarefa.json');
  if (!existsSync(local)) return decide('deny', 'Nenhuma tarefa reservada nesta pasta. Use a skill pegar-tarefa.');
  const reserva = JSON.parse(readFileSync(local, 'utf8'));
  if (!isCoberto(arquivo, reserva.arquivos)) {
    decide('deny', `${arquivo} não está na reserva da tarefa #${reserva.tarefa}. Rode: node scripts/tarefa.mjs ampliar ${arquivo}`);
  }
}

try {
  const { tool_name: ferramenta, tool_input: entrada, cwd } = JSON.parse(readFileSync(0, 'utf8'));
  if (ferramenta === 'Bash' || ferramenta === 'PowerShell') {
    if (PROIBIDOS.some((regra) => regra.test(entrada.command))) decide('deny', 'Só uma pessoa pode aprovar, pela página do GitHub.');
    else if (PUBLICACOES.some((regra) => regra.test(entrada.command))) decide('ask', 'Publicação: o dono da tarefa precisa aprovar.');
  } else {
    checkEdicao(resolveReal(resolve(cwd ?? process.cwd(), entrada.file_path ?? entrada.notebook_path)));
  }
} catch (erro) {
  console.error(`A guarda falhou e bloqueou a ação: ${erro.message}`);
  process.exitCode = 2;
}
