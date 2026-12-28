import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Recusa } from './reservas.mjs';

const run = promisify(execFile);
const BRANCH = 'coordenacao';
const ARQUIVO = 'reservas.json';

async function gh(...argumentos) {
  const { stdout } = await run('gh', argumentos, { maxBuffer: 20_000_000 });
  return stdout.trim();
}

export async function createRepositorio() {
  const nome = process.env.GITHUB_REPOSITORY ?? 'Sismo-AI/sismo';
  const base = `repos/${nome}`;
  return {
    getPessoa: () => gh('api', 'user', '--jq', '.login'),
    async getIssue(numero) {
      const issue = JSON.parse(await gh('api', `${base}/issues/${numero}`));
      if (issue.pull_request) throw new Recusa(`#${numero} é um PR, não uma tarefa.`);
      return {
        numero,
        titulo: issue.title,
        corpo: issue.body,
        aberta: issue.state === 'open',
        responsaveis: issue.assignees.map((pessoa) => pessoa.login),
      };
    },
    async listTarefas() {
      const paginas = JSON.parse(await gh('api', '--paginate', '--slurp', `${base}/issues?state=open&labels=tarefa&per_page=100`));
      return paginas.flat().filter((issue) => !issue.pull_request);
    },
    async readReservas() {
      const resposta = JSON.parse(await gh('api', `${base}/contents/${ARQUIVO}?ref=${BRANCH}`));
      return { reservas: JSON.parse(Buffer.from(resposta.content, 'base64').toString('utf8')), versao: resposta.sha };
    },
    async writeReservas(reservas, versao, mensagem) {
      const conteudo = Buffer.from(`${JSON.stringify(reservas, null, 2)}\n`).toString('base64');
      try {
        await gh('api', '--method', 'PUT', `${base}/contents/${ARQUIVO}`, '-f', `branch=${BRANCH}`, '-f', `sha=${versao}`, '-f', `message=${mensagem}`, '-f', `content=${conteudo}`);
        return true;
      } catch (erro) {
        if (/HTTP 409/.test(erro.stderr ?? '')) return false;
        throw erro;
      }
    },
    async createCoordenacao() {
      const principal = await gh('api', `${base}/git/ref/heads/main`, '--jq', '.object.sha');
      await gh('api', '--method', 'POST', `${base}/git/refs`, '-f', `ref=refs/heads/${BRANCH}`, '-f', `sha=${principal}`);
      await gh('api', '--method', 'PUT', `${base}/contents/${ARQUIVO}`, '-f', `branch=${BRANCH}`, '-f', 'message=chore: cria a lista de reservas', '-f', `content=${Buffer.from('[]\n').toString('base64')}`);
    },
    addResponsavel: (numero, pessoa) => gh('api', '--method', 'POST', `${base}/issues/${numero}/assignees`, '-f', `assignees[]=${pessoa}`),
    async listArquivosDoPr(numero) {
      const paginas = JSON.parse(await gh('api', '--paginate', '--slurp', `${base}/pulls/${numero}/files?per_page=100`));
      return paginas.flat().flatMap((arquivo) => [arquivo.filename, arquivo.previous_filename].filter(Boolean));
    },
  };
}
