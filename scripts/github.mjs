import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Recusa } from './reservas.mjs';

const run = promisify(execFile);
const MARCA = '<!-- sismo:em-andamento -->';

async function gh(...argumentos) {
  const { stdout } = await run('gh', ['api', ...argumentos], { maxBuffer: 20_000_000 });
  return stdout.trim();
}

const ghJson = async (...argumentos) => JSON.parse(await gh(...argumentos));
const ghLista = async (caminho) => (await ghJson('--paginate', '--slurp', caminho)).flat();

export function createRepositorio() {
  const base = `repos/${process.env.GITHUB_REPOSITORY ?? 'Sismo-AI/sismo'}`;

  async function buildIssue(issue) {
    const comentarios = issue.assignees.length > 0 ? await ghLista(`${base}/issues/${issue.number}/comments?per_page=100`) : [];
    return {
      numero: issue.number,
      titulo: issue.title,
      corpo: issue.body ?? '',
      aberta: issue.state === 'open',
      tarefa: issue.labels.some((label) => label.name === 'tarefa'),
      daEquipe: ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(issue.author_association),
      responsaveis: issue.assignees.map((pessoa) => pessoa.login),
      sinais: comentarios
        .filter((comentario) => comentario.body.startsWith(MARCA))
        .map((comentario) => ({ id: comentario.id, pessoa: comentario.user.login, desde: comentario.created_at })),
    };
  }

  async function getIssue(numero) {
    const issue = await ghJson(`${base}/issues/${numero}`);
    if (issue.pull_request) throw new Recusa(`#${numero} é um PR, não uma tarefa.`);
    return buildIssue(issue);
  }

  async function listTarefas() {
    const issues = await ghLista(`${base}/issues?state=open&labels=tarefa&per_page=100`);
    const atuais = await Promise.all(issues.filter((issue) => !issue.pull_request).map((issue) => getIssue(issue.number)));
    return atuais.filter((issue) => issue.aberta);
  }

  return {
    wait: () => new Promise((continuar) => setTimeout(continuar, 2000)),
    getPessoa: () => gh('user', '--jq', '.login'),
    getIssue,
    listTarefas,
    listAtribuidas: async () => (await listTarefas()).filter((issue) => issue.responsaveis.length > 0),
    addResponsavel: (numero, pessoa) => gh('--method', 'POST', `${base}/issues/${numero}/assignees`, '-f', `assignees[]=${pessoa}`),
    removeResponsavel: (numero, pessoa) => gh('--method', 'DELETE', `${base}/issues/${numero}/assignees`, '-f', `assignees[]=${pessoa}`),
    async createSinal(numero, pessoa) {
      const texto = `${MARCA}\n**Em andamento** com o agente de ${pessoa}. Os arquivos listados nesta tarefa estão em uso até o merge.`;
      return (await ghJson('--method', 'POST', `${base}/issues/${numero}/comments`, '-f', `body=${texto}`)).id;
    },
    deleteSinal: (id) => gh('--method', 'DELETE', `${base}/issues/comments/${id}`),
    updateCorpo: (numero, corpo) => gh('--method', 'PATCH', `${base}/issues/${numero}`, '-f', `body=${corpo}`),
    async getPr(numero) {
      const [pr, arquivos] = await Promise.all([ghJson(`${base}/pulls/${numero}`), ghLista(`${base}/pulls/${numero}/files?per_page=100`)]);
      return {
        destino: pr.base.ref,
        mesmoRepositorio: pr.head.repo?.full_name === pr.base.repo.full_name,
        branch: pr.head.ref,
        autor: pr.user.login,
        corpo: pr.body,
        arquivos: arquivos.flatMap((arquivo) => [arquivo.filename, arquivo.previous_filename].filter(Boolean)),
      };
    },
  };
}
