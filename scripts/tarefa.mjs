import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRepositorio } from './github.mjs';
import { Recusa, checkPr, extendTarefa, getTarefaDaBranch, listConflitos, parseTarefa, releaseTarefa, takeTarefa } from './reservas.mjs';

const local = join(dirname(fileURLToPath(import.meta.url)), '..', '.sismo', 'tarefa.json');
const readLocal = () => (existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : null);

function writeLocal(reserva) {
  mkdirSync(dirname(local), { recursive: true });
  writeFileSync(local, `${JSON.stringify(reserva, null, 2)}\n`);
}

function parseNumero(texto) {
  if (!/^[1-9]\d*$/.test(texto ?? '')) throw new Recusa('Informe o número da tarefa.');
  return Number(texto);
}

const comandos = {
  async iniciar(repositorio) {
    await repositorio.createCoordenacao();
    console.log('Lista de reservas criada na branch coordenacao.');
  },

  async listar(repositorio) {
    const [{ reservas }, issues] = await Promise.all([repositorio.readReservas(), repositorio.listTarefas()]);
    const abertas = new Set(issues.map((issue) => issue.number));
    console.log('Em andamento:');
    for (const r of reservas) console.log(`  #${r.tarefa} ${r.pessoa}, desde ${r.desde}: ${r.arquivos.join(', ')}`);
    if (reservas.length === 0) console.log('  nenhuma');
    console.log('Outras tarefas:');
    for (const issue of issues.filter((item) => !reservas.some((r) => r.tarefa === item.number))) {
      let estado = 'LIVRE';
      try {
        const { arquivos, dependencias } = parseTarefa(issue.body);
        const ocupadas = [...new Set(listConflitos(reservas, issue.number, arquivos).map((c) => `#${c.tarefa}`))];
        const pendentes = dependencias.filter((numero) => abertas.has(numero)).map((numero) => `#${numero}`);
        if (arquivos.length === 0) estado = 'SEM ARQUIVOS';
        else if (issue.assignees.length > 0) estado = `DE ${issue.assignees.map((pessoa) => pessoa.login).join(', ')}`;
        else if (pendentes.length > 0) estado = `ESPERA ${pendentes.join(', ')}`;
        else if (ocupadas.length > 0) estado = `ARQUIVO EM USO por ${ocupadas.join(', ')}`;
      } catch (erro) {
        if (!(erro instanceof Recusa)) throw erro;
        estado = erro.message;
      }
      console.log(`  #${issue.number} ${issue.title} [${estado}]`);
    }
  },

  async pegar(repositorio, [numero]) {
    const atual = readLocal();
    if (atual) throw new Recusa(`Esta pasta já trabalha na tarefa #${atual.tarefa}. Use outra worktree.`);
    const pessoa = await repositorio.getPessoa();
    const reserva = await takeTarefa(repositorio, { tarefa: parseNumero(numero), pessoa, agora: new Date().toISOString() });
    writeLocal(reserva);
    console.log(`Tarefa #${reserva.tarefa} reservada para ${pessoa}:\n${reserva.arquivos.map((a) => `- ${a}`).join('\n')}`);
    await repositorio.addResponsavel(reserva.tarefa, pessoa).catch(() => console.error('Reserva feita, mas não consegui marcar a pessoa na issue.'));
  },

  async ampliar(repositorio, arquivos) {
    const atual = readLocal();
    if (!atual) throw new Recusa('Esta pasta não tem tarefa.');
    const reserva = await extendTarefa(repositorio, { tarefa: atual.tarefa, pessoa: await repositorio.getPessoa(), arquivos });
    writeLocal(reserva);
    console.log(`Reserva da tarefa #${reserva.tarefa} ampliada.`);
  },

  async soltar(repositorio, [numero, opcao]) {
    const tarefa = parseNumero(numero);
    const forcar = opcao === '--forcar';
    const pessoa = forcar ? '' : await repositorio.getPessoa();
    const soltou = await releaseTarefa(repositorio, { tarefa, pessoa, forcar });
    if (readLocal()?.tarefa === tarefa) rmSync(local);
    console.log(soltou ? `Tarefa #${tarefa} liberada.` : `A tarefa #${tarefa} já estava livre.`);
  },

  async liberar(repositorio) {
    const tarefa = getTarefaDaBranch(process.env.PR_BRANCH ?? '');
    if (!tarefa) throw new Recusa('A branch do PR não indica a tarefa.');
    await comandos.soltar(repositorio, [String(tarefa), '--forcar']);
  },

  async conferir(repositorio) {
    const { PR_NUMERO, PR_BRANCH, PR_AUTOR } = process.env;
    const [{ reservas }, arquivos] = await Promise.all([repositorio.readReservas(), repositorio.listArquivosDoPr(parseNumero(PR_NUMERO))]);
    const problemas = checkPr(reservas, { branch: PR_BRANCH ?? '', autor: PR_AUTOR, arquivos });
    if (problemas.length > 0) throw new Recusa(problemas.join('\n'));
    console.log('Todos os arquivos do PR estão na reserva.');
  },
};

try {
  const [comando, ...argumentos] = process.argv.slice(2);
  if (!Object.hasOwn(comandos, comando ?? '')) throw new Recusa(`Use: ${Object.keys(comandos).join(', ')}.`);
  await comandos[comando](await createRepositorio(), argumentos);
} catch (erro) {
  console.error(erro instanceof Recusa ? erro.message : `Falha ao falar com o GitHub: ${erro.stderr || erro.message}`);
  process.exitCode = 1;
}
