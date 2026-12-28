import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRepositorio } from './github.mjs';
import { Recusa, checkPr, extendTarefa, listConflitos, listReservas, parseTarefa, releaseTarefa, takeTarefa } from './reservas.mjs';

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
  async listar(repositorio) {
    const [reservas, issues] = await Promise.all([listReservas(repositorio), repositorio.listTarefas()]);
    const abertas = new Set(issues.map((issue) => issue.numero));
    console.log('Em andamento:');
    for (const r of reservas) console.log(`  #${r.tarefa} ${r.pessoa}, desde ${r.desde}: ${r.arquivos.join(', ')}`);
    if (reservas.length === 0) console.log('  nenhuma');
    console.log('Outras tarefas:');
    for (const issue of issues.filter((item) => !reservas.some((r) => r.tarefa === item.numero))) {
      let estado = 'LIVRE';
      try {
        const { arquivos, dependencias } = parseTarefa(issue.corpo);
        const ocupadas = [...new Set(listConflitos(reservas, issue.numero, arquivos).map((c) => `#${c.tarefa}`))];
        const pendentes = dependencias.filter((numero) => abertas.has(numero)).map((numero) => `#${numero}`);
        if (!issue.daEquipe) estado = 'NÃO É DA EQUIPE';
        else if (arquivos.length === 0) estado = 'SEM ARQUIVOS';
        else if (pendentes.length > 0) estado = `ESPERA ${pendentes.join(', ')}`;
        else if (ocupadas.length > 0) estado = `ARQUIVO EM USO por ${ocupadas.join(', ')}`;
        else if (issue.responsaveis.length > 0) estado = `LIVRE só para ${issue.responsaveis.join(', ')}`;
      } catch (erro) {
        if (!(erro instanceof Recusa)) throw erro;
        estado = erro.message;
      }
      console.log(`  #${issue.numero} ${issue.titulo} [${estado}]`);
    }
  },

  async pegar(repositorio, [numero]) {
    const atual = readLocal();
    if (atual) throw new Recusa(`Esta pasta já trabalha na tarefa #${atual.tarefa}. Use outra worktree.`);
    const pessoa = await repositorio.getPessoa();
    const reserva = await takeTarefa(repositorio, { tarefa: parseNumero(numero), pessoa });
    writeLocal(reserva);
    console.log(`Tarefa #${reserva.tarefa} em andamento com ${pessoa}. Arquivos:\n${reserva.arquivos.map((a) => `- ${a}`).join('\n')}`);
  },

  async ampliar(repositorio, arquivos) {
    const atual = readLocal();
    if (!atual) throw new Recusa('Esta pasta não tem tarefa.');
    const reserva = await extendTarefa(repositorio, { tarefa: atual.tarefa, pessoa: await repositorio.getPessoa(), arquivos });
    writeLocal(reserva);
    console.log(`Arquivos acrescentados à tarefa #${reserva.tarefa}.`);
  },

  async soltar(repositorio, [numero, opcao]) {
    const tarefa = parseNumero(numero);
    const forcar = opcao === '--forcar';
    const pessoa = forcar ? '' : await repositorio.getPessoa();
    const soltou = await releaseTarefa(repositorio, { tarefa, pessoa, forcar });
    if (readLocal()?.tarefa === tarefa) rmSync(local);
    console.log(soltou ? `Tarefa #${tarefa} liberada.` : `A tarefa #${tarefa} já estava livre.`);
  },

  async conferir(repositorio) {
    const [reservas, pr] = await Promise.all([listReservas(repositorio), repositorio.getPr(parseNumero(process.env.PR_NUMERO))]);
    const problemas = checkPr(reservas, pr);
    if (problemas.length > 0) throw new Recusa(problemas.join('\n'));
    console.log('O PR só mexe nos arquivos da própria tarefa.');
  },
};

try {
  const [comando, ...argumentos] = process.argv.slice(2);
  if (!Object.hasOwn(comandos, comando ?? '')) throw new Recusa(`Use: ${Object.keys(comandos).join(', ')}.`);
  await comandos[comando](createRepositorio(), argumentos);
} catch (erro) {
  console.error(erro instanceof Recusa ? erro.message : `Falha ao falar com o GitHub: ${erro.stderr || erro.message}`);
  process.exitCode = 1;
}
