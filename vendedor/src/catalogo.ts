import type { CenarioDemonstracao, FiltroOfertas, LaudoDiagnostico, Oferta, PerfilLaudoDiagnostico } from './tipos.ts';

const OFERTA_BLOQUEADA_ID = 'ofe-peca-99';

const CATALOGO_OFERTAS: readonly Oferta[] = [
  {
    ofertaId: 'ofe-diag-01',
    fornecedorId: 'forn-manutencao',
    tipo: 'diagnostico',
    descricao: 'Diagnóstico remoto de vibração',
    precoCentavos: 15000,
    prazoHoras: 1,
    validaAte: '2027-01-31T23:59:59Z',
  },
  {
    ofertaId: 'ofe-peca-01',
    fornecedorId: 'forn-rolamentos',
    tipo: 'peca',
    descricao: 'Rolamento do motor M-204',
    precoCentavos: 280000,
    prazoHoras: 48,
    validaAte: '2027-01-31T23:59:59Z',
    codigoPeca: 'ROL-6205',
  },
  {
    ofertaId: 'ofe-peca-exp-01',
    fornecedorId: 'forn-rolamentos',
    tipo: 'peca',
    descricao: 'Rolamento do motor M-204 (entrega expressa)',
    precoCentavos: 360000,
    prazoHoras: 12,
    validaAte: '2027-01-31T23:59:59Z',
    codigoPeca: 'ROL-6205',
  },
  {
    ofertaId: OFERTA_BLOQUEADA_ID,
    fornecedorId: 'forn-rolamentos',
    tipo: 'peca',
    descricao: 'Conjunto reforçado de rolamentos ROL-6205',
    precoCentavos: 900000,
    prazoHoras: 24,
    validaAte: '2027-01-31T23:59:59Z',
    codigoPeca: 'ROL-6205',
  },
  {
    ofertaId: 'ofe-tec-01',
    fornecedorId: 'forn-manutencao',
    tipo: 'tecnico',
    descricao: 'Técnico para trocar o rolamento',
    precoCentavos: 105000,
    prazoHoras: 119,
    validaAte: '2027-01-31T23:59:59Z',
    atendimentoEm: '2027-01-03T11:00:00Z',
  },
  {
    ofertaId: 'ofe-tec-urg-01',
    fornecedorId: 'forn-manutencao',
    tipo: 'tecnico',
    descricao: 'Técnico de plantão para trocar o rolamento',
    precoCentavos: 140000,
    prazoHoras: 12,
    validaAte: '2027-01-31T23:59:59Z',
    atendimentoEm: '2026-12-30T08:00:00Z',
  },
  {
    ofertaId: 'ofe-peca-expirada',
    fornecedorId: 'forn-rolamentos',
    tipo: 'peca',
    descricao: 'Rolamento do motor M-204 (lote vencido)',
    precoCentavos: 250000,
    prazoHoras: 48,
    validaAte: '2025-01-01T00:00:00Z',
    codigoPeca: 'ROL-6205',
  },
];

const PERFIS_LAUDO: Readonly<Record<PerfilLaudoDiagnostico, LaudoDiagnostico>> = {
  falha_5_dias: {
    causaProvavel: 'Spalling inicial em pista externa do rolamento (assinatura BPFO >1 kHz, Zona C/D ISO 20816-3)',
    confianca: 0.87,
    diasAteFalha: 5,
    precisaPeca: true,
    codigoPeca: 'ROL-6205',
  },
  falha_1_dia: {
    causaProvavel: 'Spalling severo em pista interna com curtose crítica (BPFI na Zona D ISO 20816-3)',
    confianca: 0.91,
    diasAteFalha: 1,
    precisaPeca: true,
    codigoPeca: 'ROL-6205',
  },
  parafuso_solto: {
    causaProvavel: 'Folga mecânica em parafuso da base rígida (1x RPM sem energia BPFO/BPFI no envelope)',
    confianca: 0.93,
    diasAteFalha: 30,
    precisaPeca: false,
  },
  rampa_transitoria: {
    causaProvavel: 'Vibração transitória em rampa de partida do inversor (20-90% RPM, tolerada pela ISO 20816-3)',
    confianca: 0.95,
    diasAteFalha: 60,
    precisaPeca: false,
  },
  diagnostico_incerto: {
    causaProvavel: 'Ruído intermitente de banda larga sem assinatura espectral conclusiva',
    confianca: 0.42,
    diasAteFalha: 3,
    precisaPeca: false,
  },
};

export function listOfertas(cenario: CenarioDemonstracao, filtro: FiltroOfertas = {}, agora: Date = new Date()): Oferta[] {
  const agoraMs = agora.getTime();
  return CATALOGO_OFERTAS.filter((oferta) => {
    if (Date.parse(oferta.validaAte) <= agoraMs) return false;
    if (cenario === 'compra_bloqueada') {
      if (oferta.tipo === 'peca' && oferta.ofertaId !== OFERTA_BLOQUEADA_ID) return false;
    } else if (oferta.ofertaId === OFERTA_BLOQUEADA_ID) {
      return false;
    }
    if (filtro.tipo !== undefined && oferta.tipo !== filtro.tipo) return false;
    if (filtro.codigoPeca !== undefined) {
      if (oferta.tipo !== 'peca' || oferta.codigoPeca !== filtro.codigoPeca) return false;
    }
    return true;
  }).map((oferta) => ({ ...oferta }));
}

export function findOfertaPorId(ofertaId: string): Oferta | null {
  const encontrada = CATALOGO_OFERTAS.find((oferta) => oferta.ofertaId === ofertaId);
  return encontrada ? { ...encontrada } : null;
}

export function readLaudoDiagnostico(perfil: PerfilLaudoDiagnostico = 'falha_5_dias'): LaudoDiagnostico {
  return { ...PERFIS_LAUDO[perfil] };
}
