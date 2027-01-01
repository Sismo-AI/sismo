import { callServico } from '../call-servico.ts';
import { findDaEmpresa } from '../find-da-empresa.ts';
import type { Dependencias, EventoChamado, Maquina, Parte } from '../tipos.ts';
import { isResolvido } from './get-situacao-chamado.ts';
import { sortEventos, toEvento } from './to-evento.ts';

export type ResumoChamado = Maquina & { chamadoId: string; abertoEm: string; resolvidoEm: string | null };
type DependenciasHistorico = Pick<Dependencias, 'historico' | 'prazoServicoMs' | 'writeRegistro'>;
type Consulta = { empresaId: string; chamadoId?: string };

export async function readEventos(consulta: Consulta, dependencias: DependenciasHistorico): Promise<Parte<EventoChamado[]>> {
  const parte = await callServico(
    {
      servico: 'historico',
      operacao: 'listar_eventos',
      chamar: () => dependencias.historico.listEventos(consulta),
      toDados: (resposta) => (Array.isArray(resposta) ? (resposta as unknown[]) : null),
    },
    dependencias,
  );
  if (parte.estado !== 'disponivel') return parte;
  const itens = parte.dados;
  const eventos = itens
    .map((item) => findDaEmpresa(toEvento(item), consulta))
    .filter((evento) => evento !== null)
    .filter(({ chamadoId }) => consulta.chamadoId === undefined || chamadoId === consulta.chamadoId);
  if (eventos.length < itens.length) {
    dependencias.writeRegistro({ evento: 'etapas_ignoradas', servicoChamado: 'historico', quantidade: itens.length - eventos.length });
  }
  return { estado: 'disponivel', dados: sortEventos(eventos) };
}

export function listResumos(eventos: EventoChamado[]): ResumoChamado[] {
  return [...new Set(eventos.map(({ chamadoId }) => chamadoId))]
    .flatMap((id) => {
      const doChamado = eventos.filter((evento) => evento.chamadoId === id);
      const inicio = doChamado.find(({ etapa }) => etapa === 'alerta') ?? doChamado[0];
      if (!inicio) return [];
      const { chamadoId, empresaId, maquinaId, instante: abertoEm } = inicio;
      const fim = isResolvido(doChamado) ? doChamado.find(({ etapa }) => etapa === 'normalizacao') : undefined;
      return [{ chamadoId, empresaId, maquinaId, abertoEm, resolvidoEm: fim?.instante ?? null }];
    })
    .toSorted((a, b) => Date.parse(b.abertoEm) - Date.parse(a.abertoEm));
}
