export class Recusa extends Error {}

export function normalizeCaminho(caminho) {
  const limpo = caminho.trim().replaceAll('\\', '/').replace(/^\.\//, '');
  const partes = limpo.replace(/\/$/, '').split('/');
  const invalido =
    limpo === '' ||
    limpo.startsWith('/') ||
    /[*?[\]{}]/.test(limpo) ||
    partes.some((parte) => parte === '' || parte === '.' || parte === '..');
  if (invalido) {
    throw new Recusa(`Caminho inválido: "${caminho}". Use um arquivo ou uma pasta terminada em "/", sem curinga.`);
  }
  return limpo;
}

export function hasConflito(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  const pastaX = x.endsWith('/') ? x : `${x}/`;
  const pastaY = y.endsWith('/') ? y : `${y}/`;
  return pastaX.startsWith(pastaY) || pastaY.startsWith(pastaX);
}

export function isCoberto(arquivo, reservados) {
  return reservados.some((item) => (item.endsWith('/') ? arquivo.startsWith(item) : arquivo === item));
}

export function listConflitos(reservas, tarefa, arquivos) {
  return reservas
    .filter((reserva) => reserva.tarefa !== tarefa)
    .flatMap((reserva) =>
      arquivos.flatMap((pedido) =>
        reserva.arquivos
          .filter((ocupado) => hasConflito(pedido, ocupado))
          .map((ocupado) => ({ tarefa: reserva.tarefa, pessoa: reserva.pessoa, pedido, ocupado })),
      ),
    );
}

function getSecao(corpo, titulo) {
  const linhas = (corpo ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
  const inicio = linhas.findIndex((linha) => linha.match(/^#{2,3}\s+(.+?)\s*$/)?.[1].toLowerCase() === titulo.toLowerCase());
  if (inicio === -1) return [];
  const resto = linhas.slice(inicio + 1);
  const fim = resto.findIndex((linha) => /^#{1,3}\s/.test(linha));
  return fim === -1 ? resto : resto.slice(0, fim);
}

export function parseTarefa(corpo) {
  const arquivos = getSecao(corpo, 'Arquivos')
    .map((linha) => linha.match(/^\s*[-*]\s+`?([^`]+?)`?\s*$/)?.[1])
    .filter(Boolean)
    .map(normalizeCaminho);
  const dependencias = [...getSecao(corpo, 'Depende de').join('\n').matchAll(/#(\d+)/g)].map((item) => Number(item[1]));
  return { arquivos: [...new Set(arquivos)], dependencias: [...new Set(dependencias)] };
}

export function getTarefaDaBranch(branch) {
  const numero = branch.match(/^[a-z]+\/(\d+)-[a-z0-9-]+$/)?.[1];
  return numero ? Number(numero) : null;
}

function requireLivre(reservas, tarefa, arquivos) {
  const conflitos = listConflitos(reservas, tarefa, arquivos);
  if (conflitos.length === 0) return;
  const detalhes = conflitos.map((c) => `- ${c.pedido} conflita com ${c.ocupado}, da tarefa #${c.tarefa} (${c.pessoa})`);
  throw new Recusa(`Arquivo em uso. Escolha outra tarefa:\n${detalhes.join('\n')}`);
}

export function addArquivos(corpo, arquivos) {
  const linhas = corpo.split(/\r?\n/);
  const inicio = linhas.findIndex((linha) => /^#{2,3}\s+Arquivos\s*$/i.test(linha));
  linhas.splice(inicio + 1, 0, '', ...arquivos.map((arquivo) => `- \`${arquivo}\``));
  return linhas.join('\n');
}

function getSinais(issue) {
  return issue.sinais.filter((sinal) => issue.responsaveis.includes(sinal.pessoa)).sort((a, b) => a.id - b.id);
}

export async function listReservas(repositorio) {
  const issues = await repositorio.listAtribuidas();
  return issues.flatMap((issue) => {
    const [sinal] = getSinais(issue);
    if (!sinal) return [];
    return [{ tarefa: issue.numero, pessoa: sinal.pessoa, sinal: sinal.id, desde: sinal.desde, arquivos: parseTarefa(issue.corpo).arquivos }];
  });
}

async function undoReserva(repositorio, { tarefa, pessoa, sinal, manterResponsavel }) {
  await repositorio.deleteSinal(sinal);
  const issue = await repositorio.getIssue(tarefa);
  const outroAgente = getSinais(issue).some((item) => item.pessoa === pessoa);
  if (!manterResponsavel && !outroAgente) await repositorio.removeResponsavel(tarefa, pessoa);
}

export async function takeTarefa(repositorio, { tarefa, pessoa }) {
  const issue = await repositorio.getIssue(tarefa);
  if (!issue.aberta) throw new Recusa(`A tarefa #${tarefa} já está fechada.`);
  if (!issue.tarefa) throw new Recusa(`A issue #${tarefa} não tem a label "tarefa".`);
  if (!issue.daEquipe) throw new Recusa(`A issue #${tarefa} não foi criada pela equipe.`);
  const [ocupante] = getSinais(issue);
  if (ocupante) throw new Recusa(`A tarefa #${tarefa} já foi pega por ${ocupante.pessoa}.`);
  if (issue.responsaveis.length > 0 && !issue.responsaveis.includes(pessoa)) {
    throw new Recusa(`A tarefa #${tarefa} é de ${issue.responsaveis.join(', ')}.`);
  }
  const { arquivos, dependencias } = parseTarefa(issue.corpo);
  if (arquivos.length === 0) throw new Recusa(`A tarefa #${tarefa} não lista os arquivos na seção "Arquivos".`);
  for (const dependencia of dependencias) {
    if ((await repositorio.getIssue(dependencia)).aberta) {
      throw new Recusa(`A tarefa #${tarefa} depende da #${dependencia}, que ainda está aberta.`);
    }
  }
  requireLivre(await listReservas(repositorio), tarefa, arquivos);

  await repositorio.addResponsavel(tarefa, pessoa);
  const sinal = await repositorio.createSinal(tarefa, pessoa);
  try {
    await repositorio.wait();
    const reservas = await listReservas(repositorio);
    const minha = reservas.find((reserva) => reserva.tarefa === tarefa);
    if (!minha) throw new Recusa(`Não consegui confirmar a tarefa #${tarefa}. Tente de novo.`);
    if (minha.sinal !== sinal) throw new Recusa(`A tarefa #${tarefa} já foi pega por ${minha.pessoa}.`);
    requireLivre(reservas.filter((reserva) => reserva.sinal < sinal), tarefa, minha.arquivos);
    return minha;
  } catch (erro) {
    await undoReserva(repositorio, { tarefa, pessoa, sinal, manterResponsavel: issue.responsaveis.includes(pessoa) });
    throw erro;
  }
}

export async function extendTarefa(repositorio, { tarefa, pessoa, arquivos }) {
  const pedidos = arquivos.map(normalizeCaminho);
  if (pedidos.length === 0) throw new Recusa('Informe os arquivos que faltam.');
  const reservas = await listReservas(repositorio);
  const atual = reservas.find((reserva) => reserva.tarefa === tarefa && reserva.pessoa === pessoa);
  if (!atual) throw new Recusa(`A tarefa #${tarefa} não está com você.`);
  requireLivre(reservas, tarefa, pedidos);
  const novos = pedidos.filter((pedido) => !atual.arquivos.includes(pedido));
  if (novos.length === 0) return atual;
  const { corpo } = await repositorio.getIssue(tarefa);
  await repositorio.updateCorpo(tarefa, addArquivos(corpo, novos));
  try {
    await repositorio.wait();
    requireLivre(await listReservas(repositorio), tarefa, novos);
  } catch (erro) {
    await repositorio.updateCorpo(tarefa, corpo);
    throw erro;
  }
  return { ...atual, arquivos: [...atual.arquivos, ...novos] };
}

export async function releaseTarefa(repositorio, { tarefa, pessoa, forcar = false }) {
  const sinais = getSinais(await repositorio.getIssue(tarefa));
  if (sinais.length === 0) return false;
  if (sinais[0].pessoa !== pessoa && !forcar) throw new Recusa(`A tarefa #${tarefa} está com ${sinais[0].pessoa}.`);
  for (const sinal of sinais) {
    await repositorio.deleteSinal(sinal.id);
    await repositorio.removeResponsavel(tarefa, sinal.pessoa);
  }
  return true;
}

export function checkPr(reservas, { destino, mesmoRepositorio, branch, autor, corpo, arquivos }) {
  if (destino === 'main') {
    return branch === 'develop' && mesmoRepositorio ? [] : ['A main só recebe PR da develop. Mude o destino deste PR para a develop.'];
  }
  if (destino !== 'develop') return ['O destino do PR precisa ser a develop.'];
  const tarefa = getTarefaDaBranch(branch);
  if (!tarefa) return [`A branch "${branch}" precisa seguir o formato tipo/numero-descricao.`];
  const reserva = reservas.find((item) => item.tarefa === tarefa);
  if (!reserva) return [`Ninguém pegou a tarefa #${tarefa}, ou ela já foi fechada.`];
  const problemas = [];
  if (reserva.pessoa !== autor) problemas.push(`A tarefa #${tarefa} está com ${reserva.pessoa}, não com ${autor}.`);
  if (![...(corpo ?? '').matchAll(/\bcloses\s+#(\d+)\b/gi)].some((item) => Number(item[1]) === tarefa)) problemas.push(`Escreva "Closes #${tarefa}" na descrição do PR.`);
  for (const arquivo of arquivos) {
    if (!isCoberto(arquivo, reserva.arquivos)) problemas.push(`${arquivo} não está na seção "Arquivos" da tarefa #${tarefa}.`);
  }
  for (const c of listConflitos(reservas, tarefa, reserva.arquivos)) {
    problemas.push(`${c.pedido} conflita com ${c.ocupado}, da tarefa #${c.tarefa} (${c.pessoa}).`);
  }
  return problemas;
}
