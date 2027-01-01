import type { NomeCena } from '../cena/paletas.ts';
import type { NomeIcone } from '../icone.tsx';
import type { CompraChamado, EtapaChamado, SituacaoChamado } from '../tipos.ts';

type Situacao = { nome: string; texto: string; icone: NomeIcone; cena: NomeCena };

const SITUACOES: Record<SituacaoChamado, Situacao> = {
  resolvido: { nome: 'Resolvido', texto: 'A vibração voltou ao normal.', icone: 'normal', cena: 'normal' },
  esperando_aprovacao: {
    nome: 'Esperando aprovação',
    texto: 'Uma compra passou do limite. Um administrador precisa decidir.',
    icone: 'espera',
    cena: 'alerta',
  },
  falta_concluir: {
    nome: 'Aprovada, falta concluir',
    texto: 'Um administrador aprovou, mas a compra ainda não terminou. Se demorar, conclua em Aprovações.',
    icone: 'espera',
    cena: 'alerta',
  },
  precisa_de_uma_pessoa: {
    nome: 'Precisa de uma pessoa',
    texto: 'O agente parou e não vai comprar mais nada sozinho neste chamado.',
    icone: 'alerta',
    cena: 'alerta',
  },
  aprovacao_vencida: {
    nome: 'Aprovação vencida',
    texto: 'O prazo acabou antes de a compra terminar. Qualquer pessoa da empresa pode pedir de novo.',
    icone: 'espera',
    cena: 'alerta',
  },
  conferindo_pagamento: {
    nome: 'Conferindo pagamento',
    texto: 'O pagamento está sendo conferido e não será cobrado de novo.',
    icone: 'carregando',
    cena: 'carregando',
  },
  reparo_agendado: {
    nome: 'Reparo agendado',
    texto: 'O técnico foi contratado. Falta a máquina voltar ao normal.',
    icone: 'normal',
    cena: 'alerta',
  },
  em_andamento: { nome: 'Em andamento', texto: 'O agente está cuidando deste chamado.', icone: 'marca', cena: 'alerta' },
};

const SEM_SITUACAO: Situacao = {
  nome: 'Situação indisponível',
  texto: 'Não conseguimos conferir as compras ou as aprovações agora. As etapas abaixo continuam valendo.',
  icone: 'vazio',
  cena: 'vazio',
};

export const getTextoSituacao = (situacao: SituacaoChamado | null): Situacao => (situacao ? SITUACOES[situacao] : SEM_SITUACAO);

export const TIPOS: Record<CompraChamado['tipo'], string> = { diagnostico: 'Diagnóstico', peca: 'Peça', tecnico: 'Técnico' };

const MOTIVOS: Record<string, string> = {
  acima_do_limite_por_compra: 'O valor passa do limite por compra.',
  orcamento_excedido: 'O valor passa do que resta do orçamento.',
  fornecedor_nao_autorizado: 'O fornecedor não está na lista permitida.',
  autorizacao_expirada: 'A validade dos limites acabou.',
  autorizacao_revogada: 'Os limites foram trocados.',
  autorizacao_inexistente: 'A máquina não tem limites definidos.',
  aprovacao_invalida: 'A aprovação não vale para esta compra.',
  aprovacao_recusada: 'Uma pessoa recusou a compra.',
  aprovacao_expirada: 'O prazo para aprovar acabou.',
  oferta_inexistente: 'A oferta não existe mais.',
  oferta_expirada: 'A oferta venceu.',
  preco_divergente: 'O preço cobrado era diferente do anunciado.',
  rede_ou_ativo_divergente: 'A cobrança veio em outra rede ou moeda.',
  destinatario_divergente: 'O destino do pagamento não era o do fornecedor.',
  pagamento_recusado: 'O pagamento não foi aceito.',
  vendedor_indisponivel: 'O fornecedor não respondeu.',
};

export type Selo = { nome: string; texto: string; icone: NomeIcone; selo: 'espera' | 'certo' | 'problema' | 'neutro' };

const SELOS_DE_ESPERA: Record<NonNullable<CompraChamado['aprovacao']>, Selo> = {
  pendente: { nome: 'Esperando aprovação', texto: '', icone: 'espera', selo: 'espera' },
  aprovada: { nome: 'Aprovada, falta concluir', texto: 'Nada foi pago ainda.', icone: 'espera', selo: 'espera' },
  usada: { nome: 'Aprovada, falta concluir', texto: 'Nada foi pago ainda.', icone: 'espera', selo: 'espera' },
  recusada: { nome: 'Recusada', texto: 'Uma pessoa recusou a compra.', icone: 'erro', selo: 'problema' },
  expirada: { nome: 'Aprovação vencida', texto: 'O prazo para decidir acabou. Nada foi pago.', icone: 'espera', selo: 'neutro' },
  reaberta: { nome: 'Reaberta', texto: 'O agente pode pedir esta compra de novo.', icone: 'espera', selo: 'espera' },
  indisponivel: {
    nome: 'Aprovação não conferida',
    texto: 'Não conseguimos conferir a aprovação agora. Nada foi pago.',
    icone: 'vazio',
    selo: 'neutro',
  },
};

export function getSeloCompra({ estado, motivo, aprovacao }: CompraChamado): Selo {
  if (estado === 'confirmada') return { nome: 'Paga', texto: '', icone: 'normal', selo: 'certo' };
  if (estado === 'pendente') {
    const texto = 'O pagamento está sendo conferido e não será cobrado de novo.';
    return { nome: 'Conferindo o pagamento', texto, icone: 'carregando', selo: 'espera' };
  }
  if (estado === 'recusada') {
    if (aprovacao === 'recusada') return SELOS_DE_ESPERA.recusada;
    return { nome: 'Não concluída', texto: MOTIVOS[motivo] ?? 'Nada foi pago.', icone: 'alerta', selo: 'problema' };
  }
  const selo = SELOS_DE_ESPERA[aprovacao ?? 'pendente'];
  return selo.texto ? selo : { ...selo, texto: MOTIVOS[motivo] ?? '' };
}

const ETAPAS: Record<EtapaChamado['etapa'], string> = {
  alerta: 'Vibração anormal',
  manual: 'Manual consultado',
  decisao: 'Decisão do agente',
  verificacao: 'Limites conferidos',
  aprovacao: 'Pedido de aprovação',
  reserva: 'Valor reservado',
  pagamento: 'Pagamento enviado',
  confirmacao: 'Pagamento confirmado',
  entrega: 'Entrega registrada',
  normalizacao: 'Máquina de volta ao normal',
  precisa_de_uma_pessoa: 'Precisa de uma pessoa',
};

const OUTROS_ESTADOS: Record<string, string> = {
  'verificacao:recusada': 'Compra não permitida',
  'aprovacao:aprovada': 'Compra aprovada',
  'aprovacao:usada': 'Aprovação usada',
  'aprovacao:recusada': 'Compra recusada por uma pessoa',
  'aprovacao:expirada': 'Aprovação vencida',
  'reserva:liberada': 'Reserva desfeita',
  'reserva:recusada': 'Valor não reservado',
  'pagamento:recusada': 'Pagamento não aceito',
  'confirmacao:pendente': 'Pagamento em conferência',
  'confirmacao:recusada': 'Pagamento não concluído',
};

export const getNomeEtapa = ({ etapa, estado }: Pick<EtapaChamado, 'etapa' | 'estado'>): string =>
  OUTROS_ESTADOS[`${etapa}:${estado}`] ?? ETAPAS[etapa];
