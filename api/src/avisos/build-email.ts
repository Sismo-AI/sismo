import type { Aviso } from './to-aviso.ts';

export type Email = { assunto: string; texto: string; html: string };

type Opcoes = { maquinaNome: string; origemDaTela: string };
type Conteudo = { assunto: string; frases: string[]; botao: string; rota: string };

const RODAPE = 'Nenhuma decisão é tomada por e-mail. Demonstração: dados fictícios e USDC de teste.';
const TROCAS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const data = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const escapeHtml = (texto: string): string => texto.replace(/[&<>"']/g, (letra) => TROCAS[letra] ?? letra);
const formatInstante = (instante: string): string => `${data.format(new Date(instante))} às ${hora.format(new Date(instante))}`;

function getConteudo({ momento, chamadoId, instante, valorCentavos = 0 }: Aviso, maquina: string): Conteudo {
  const quando = formatInstante(instante);
  const chamado = { botao: 'Ver o chamado', rota: `/chamados/${encodeURIComponent(chamadoId)}` };
  switch (momento) {
    case 'problema_encontrado':
      return {
        ...chamado,
        assunto: `${maquina}: vibração acima do normal`,
        frases: [`O sensor percebeu o problema em ${quando}.`, 'O agente abriu um chamado e vai procurar a causa e o reparo.'],
      };
    case 'compra_esperando_aprovacao':
      return {
        assunto: `${maquina}: uma compra de ${reais.format(valorCentavos / 100)} espera sua aprovação`,
        frases: [`O agente fez o pedido em ${quando}. Ele vale por 30 minutos.`, 'O pagamento só é feito se um administrador aprovar.'],
        botao: 'Ver a compra',
        rota: '/aprovacoes',
      };
    case 'precisa_de_uma_pessoa':
      return {
        ...chamado,
        assunto: `${maquina}: o agente precisa de uma pessoa`,
        frases: [`O agente parou em ${quando} e espera uma pessoa para seguir.`, 'O chamado mostra o motivo e o que já foi feito.'],
      };
    case 'resolvido':
      return {
        ...chamado,
        assunto: `${maquina}: a vibração voltou ao normal`,
        frases: [`A máquina voltou ao normal em ${quando}, e o chamado foi resolvido.`],
      };
  }
}

export function buildEmail(aviso: Aviso, { maquinaNome, origemDaTela }: Opcoes): Email {
  const { assunto, frases, botao, rota } = getConteudo(aviso, maquinaNome);
  const link = `${origemDaTela}${rota}`;
  const paragrafos = frases.map((frase) => `<p>${escapeHtml(frase)}</p>`).join('');
  return {
    assunto,
    texto: [assunto, ...frases, `${botao}: ${link}`, RODAPE].join('\n\n'),
    html: [
      '<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#eef2f1;color:#0f1f1e;font:18px/1.5 Arial,sans-serif">',
      '<div style="max-width:560px;margin:0 auto;padding:28px;border-radius:20px;background:#fff">',
      `<p><strong>Sismo</strong></p><h1 style="font-size:26px;line-height:1.25">${escapeHtml(assunto)}</h1>${paragrafos}`,
      `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 26px;border-radius:30px;background:#0f1f1e;color:#fff;text-decoration:none;font-weight:bold">${botao}</a></p>`,
      `<p style="font-size:15px;color:#4a5b59">${RODAPE}</p></div></body></html>`,
    ].join(''),
  };
}
