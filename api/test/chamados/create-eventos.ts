import type { Dependencias, EtapaChamado } from '../../src/tipos.ts';
import { createDependencias, maquina } from '../create-dependencias.ts';
import { readContrato } from '../load-contratos.ts';

export const readEvento = (nome: string) => readContrato(`exemplos/evento-chamado/valido-${nome}.json`);

export const evento = (
  etapa: EtapaChamado,
  instante = '2026-12-29T12:00:00.000Z',
  { chamadoId = 'cha-0001', ...mudancas }: { chamadoId?: string; [campo: string]: unknown } = {},
) => ({
  ...maquina,
  eventoId: `${chamadoId}:${etapa}:1`,
  chamadoId,
  instante,
  origem: 'agente',
  etapa,
  descricao: `Etapa ${etapa}`,
  ...mudancas,
});

export const normalizacao = evento('normalizacao', '2026-12-29T12:30:00.000Z');

export const pecaPaga = readContrato('exemplos/lista-compras/valido-peca-paga.json').compras[0];

export const createCompra = (tipo: string, resultado: object = {}) => ({
  ...pecaPaga,
  resultado: { ...pecaPaga.resultado, chaveCompra: `cha-0001:${tipo}`, ...resultado },
});

type Servicos = { eventos?: unknown; compras?: unknown[]; aprovacoes?: unknown[]; agora?: Date };

export function createServicosChamado({ eventos = [evento('alerta')], compras = [], aprovacoes = [], agora }: Servicos = {}) {
  const consultas: unknown[] = [];
  const base = createDependencias().dependencias;
  const mudancas: Partial<Dependencias> = {
    ...(agora ? { getAgora: () => agora } : {}),
    historico: {
      listEventos: async (consulta) => {
        consultas.push(consulta);
        return eventos;
      },
    },
    pagamentos: { ...base.pagamentos, listCompras: async () => ({ compras }) },
    mandatos: { ...base.mandatos, listAprovacoes: async () => ({ aprovacoes }) },
  };
  return { ...createDependencias(mudancas), consultas };
}
