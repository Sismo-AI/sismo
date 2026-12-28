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
  const inicio = linhas.findIndex((linha) => new RegExp(`^#{2,3}\\s+${titulo}\\s*$`, 'i').test(linha));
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

async function updateReservas(repositorio, mudar, mensagem) {
  for (let tentativa = 0; tentativa < 8; tentativa += 1) {
    const { reservas, versao } = await repositorio.readReservas();
    const novas = mudar(reservas);
    if (await repositorio.writeReservas(novas, versao, mensagem)) return novas;
    await new Promise((continuar) => setTimeout(continuar, repositorio.espera ?? 200 + Math.random() * 600));
  }
  throw new Recusa('Muitas reservas ao mesmo tempo. Nada foi reservado; tente de novo.');
}

export async function takeTarefa(repositorio, { tarefa, pessoa, agora }) {
  const issue = await repositorio.getIssue(tarefa);
  if (!issue.aberta) throw new Recusa(`A tarefa #${tarefa} já está fechada.`);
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
  const nova = { tarefa, pessoa, arquivos, desde: agora };
  await updateReservas(
    repositorio,
    (reservas) => {
      const atual = reservas.find((reserva) => reserva.tarefa === tarefa);
      if (atual) throw new Recusa(`A tarefa #${tarefa} já foi pega por ${atual.pessoa}.`);
      requireLivre(reservas, tarefa, arquivos);
      return [...reservas, nova];
    },
    `chore: reserva a tarefa #${tarefa}`,
  );
  return nova;
}

export async function extendTarefa(repositorio, { tarefa, pessoa, arquivos }) {
  const pedidos = arquivos.map(normalizeCaminho);
  if (pedidos.length === 0) throw new Recusa('Informe os arquivos que faltam.');
  const novas = await updateReservas(
    repositorio,
    (reservas) => {
      const atual = reservas.find((reserva) => reserva.tarefa === tarefa && reserva.pessoa === pessoa);
      if (!atual) throw new Recusa(`Você não tem a reserva da tarefa #${tarefa}.`);
      requireLivre(reservas, tarefa, pedidos);
      const ampliada = { ...atual, arquivos: [...new Set([...atual.arquivos, ...pedidos])] };
      return reservas.map((reserva) => (reserva === atual ? ampliada : reserva));
    },
    `chore: amplia a reserva da tarefa #${tarefa}`,
  );
  return novas.find((reserva) => reserva.tarefa === tarefa);
}

export async function releaseTarefa(repositorio, { tarefa, pessoa, forcar = false }) {
  const { reservas } = await repositorio.readReservas();
  if (!reservas.some((reserva) => reserva.tarefa === tarefa)) return false;
  await updateReservas(
    repositorio,
    (atuais) => {
      const atual = atuais.find((reserva) => reserva.tarefa === tarefa);
      if (atual && atual.pessoa !== pessoa && !forcar) {
        throw new Recusa(`A reserva da tarefa #${tarefa} é de ${atual.pessoa}.`);
      }
      return atuais.filter((reserva) => reserva.tarefa !== tarefa);
    },
    `chore: libera a tarefa #${tarefa}`,
  );
  return true;
}

export function checkPr(reservas, { branch, autor, arquivos }) {
  const tarefa = getTarefaDaBranch(branch);
  if (!tarefa) return [`A branch "${branch}" precisa seguir o formato tipo/numero-descricao.`];
  const reserva = reservas.find((item) => item.tarefa === tarefa);
  if (!reserva) return [`A tarefa #${tarefa} não está reservada.`];
  const problemas = arquivos
    .filter((arquivo) => !isCoberto(arquivo, reserva.arquivos))
    .map((arquivo) => `${arquivo} não está na reserva da tarefa #${tarefa}.`);
  if (reserva.pessoa !== autor) problemas.unshift(`A tarefa #${tarefa} está reservada por ${reserva.pessoa}, não por ${autor}.`);
  return problemas;
}
