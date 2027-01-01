import { randomUUID } from 'node:crypto';
import type { Entrega, LaudoDiagnostico, Oferta } from './tipos.ts';

const MS_POR_HORA = 3_600_000;

export function createEntrega(oferta: Oferta, laudo: LaudoDiagnostico, agora: Date = new Date()): Entrega {
  const base = {
    comprovanteId: `comp-${randomUUID()}`,
    ofertaId: oferta.ofertaId,
    fornecedorId: oferta.fornecedorId,
    entregueEm: agora.toISOString(),
  };

  if (oferta.tipo === 'diagnostico') {
    const diagnostico: LaudoDiagnostico = laudo.precisaPeca
      ? {
          causaProvavel: laudo.causaProvavel,
          confianca: laudo.confianca,
          diasAteFalha: laudo.diasAteFalha,
          precisaPeca: true,
          codigoPeca: laudo.codigoPeca,
        }
      : {
          causaProvavel: laudo.causaProvavel,
          confianca: laudo.confianca,
          diasAteFalha: laudo.diasAteFalha,
          precisaPeca: false,
        };
    return {
      ...base,
      tipo: 'diagnostico',
      diagnostico,
    };
  }

  if (oferta.tipo === 'peca') {
    return {
      ...base,
      tipo: 'peca',
      previsaoEntregaEm: new Date(agora.getTime() + oferta.prazoHoras * MS_POR_HORA).toISOString(),
    };
  }

  return {
    ...base,
    tipo: 'tecnico',
    agendadoPara: oferta.atendimentoEm,
  };
}
