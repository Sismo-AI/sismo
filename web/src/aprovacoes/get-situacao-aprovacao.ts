import type { NomeIcone } from '../icone.tsx';
import type { Aprovacao, ResultadoDecisao, SituacaoCompra } from '../tipos.ts';

export type SituacaoAprovacao = { nome: string; texto: string; icone: NomeIcone; selo: 'espera' | 'certo' | 'problema' | 'neutro' };

const COMPRAS: Record<SituacaoCompra, SituacaoAprovacao> = {
  concluida: { nome: 'Aprovada e paga', texto: 'A compra foi concluída.', icone: 'normal', selo: 'certo' },
  conferindo: {
    nome: 'Aprovada, conferindo o pagamento',
    texto: 'O pagamento está sendo conferido e não será cobrado de novo.',
    icone: 'carregando',
    selo: 'espera',
  },
  nao_concluida: {
    nome: 'Aprovada, compra não concluída',
    texto: 'A aprovação foi gravada, mas a compra ainda não foi feita.',
    icone: 'alerta',
    selo: 'problema',
  },
  indisponivel: {
    nome: 'Aprovada',
    texto: 'Não conseguimos conferir agora se a compra foi concluída.',
    icone: 'vazio',
    selo: 'neutro',
  },
};

export function formatTempoRestante(expiraEm: string, agora: string): string {
  const minutos = Math.ceil((Date.parse(expiraEm) - Date.parse(agora)) / 60_000);
  return minutos <= 1 ? 'Falta menos de 1 minuto para decidir.' : `Faltam ${minutos} minutos para decidir.`;
}

export function getSituacaoAprovacao(aprovacao: Aprovacao, agora: string): SituacaoAprovacao {
  const { estado, compra, expiraEm, reabertaEm } = aprovacao;
  if (estado === 'pendente') {
    return { nome: 'Esperando decisão', texto: formatTempoRestante(expiraEm, agora), icone: 'espera', selo: 'espera' };
  }
  if (estado === 'expirada') {
    return { nome: 'Vencida', texto: 'Ninguém decidiu a tempo. Nada foi pago.', icone: 'espera', selo: 'neutro' };
  }
  if (estado !== 'recusada') return COMPRAS[compra ?? 'indisponivel'];
  if (compra === 'concluida' || compra === 'conferindo') {
    return { ...COMPRAS[compra], nome: compra === 'concluida' ? 'Reaberta e paga' : 'Reaberta, conferindo o pagamento' };
  }
  if (reabertaEm) {
    return { nome: 'Reaberta', texto: 'O agente pode procurar esta compra de novo.', icone: 'normal', selo: 'neutro' };
  }
  return { nome: 'Recusada', texto: 'O agente não compra este item enquanto um administrador não reabrir.', icone: 'erro', selo: 'neutro' };
}

export function getTextoDecisao({ estado, compra, agenteAvisado }: ResultadoDecisao): string {
  const texto = estado === 'recusada' ? 'Compra recusada.' : `${COMPRAS[compra ?? 'indisponivel'].nome}.`;
  return `${texto} ${agenteAvisado ? 'O agente foi avisado.' : 'O agente ainda não recebeu o aviso.'}`;
}
