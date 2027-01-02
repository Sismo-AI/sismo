import { callServico } from '../call-servico.ts';
import type { Aprovacao, AvisoRetomada, Dependencias, MotivoRetomada } from '../tipos.ts';
import { getChamadoId } from './read-aprovacoes.ts';

const NOMES: Record<MotivoRetomada, string> = {
  compra_retomada: 'retomada',
  aprovacao_recusada: 'recusada',
  aprovacao_vencida: 'vencida',
  compra_reaberta: 'reaberta',
};

export async function sendAviso(aviso: AvisoRetomada, dependencias: Dependencias): Promise<boolean> {
  const avisar = () =>
    callServico(
      {
        servico: 'agente',
        operacao: 'retomada_chamado',
        chamar: () => dependencias.agente.continueChamado({ tipo: 'retomada', dados: aviso }),
        toDados: () => true,
      },
      dependencias,
    );
  if ((await avisar()).estado === 'disponivel') return true;
  return (await avisar()).estado === 'disponivel';
}

export function notifyAgente(
  motivo: MotivoRetomada,
  tentativa: string,
  aprovacao: Aprovacao,
  dependencias: Dependencias,
): Promise<boolean> {
  const { aprovacaoId, empresaId, maquinaId, chaveCompra } = aprovacao;
  const chamadoId = getChamadoId(aprovacao);
  const eventoId = `${chamadoId}:${NOMES[motivo]}:${aprovacaoId}:${tentativa}`;
  return sendAviso({ eventoId, empresaId, maquinaId, chamadoId, motivo, chaveCompra }, dependencias);
}
