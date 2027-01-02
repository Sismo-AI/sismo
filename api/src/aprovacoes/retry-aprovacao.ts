import { requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Conta, Dependencias } from '../tipos.ts';
import { toMesmaAprovacao } from './decide-aprovacao.ts';
import { getAcao, needsCompra, type Acao } from './get-acao.ts';
import { notifyAgente } from './notify-agente.ts';
import { findSituacao, getChamadoId, readCompras, requireAprovacao } from './read-aprovacoes.ts';

async function requireAcao(acao: Acao, aprovacaoId: string, conta: Conta, dependencias: Dependencias) {
  const { aprovacao, isUltima } = await requireAprovacao(aprovacaoId, conta, dependencias);
  if (!isUltima) throw new Recusa('aprovacao_substituida');
  const compras = needsCompra(aprovacao) ? await readCompras(conta.empresaId, getChamadoId(aprovacao), dependencias) : undefined;
  const compra = findSituacao(aprovacao, compras);
  if (compra === 'indisponivel') throw new Recusa('servico_indisponivel');
  if (getAcao(aprovacao, compra, dependencias.getAgora()) !== acao) throw new Recusa('acao_indisponivel');
  return aprovacao;
}

const getTentativa = ({ getAgora }: Dependencias): string => String(getAgora().getTime());

export async function requestAgain(aprovacaoId: string, conta: Conta, dependencias: Dependencias): Promise<void> {
  const aprovacao = await requireAcao('pedir_de_novo', aprovacaoId, conta, dependencias);
  dependencias.writeRegistro({ evento: 'aprovacao_pedida_de_novo', aprovacaoId, usuarioId: conta.usuarioId });
  if (!(await notifyAgente('aprovacao_vencida', getTentativa(dependencias), aprovacao, dependencias))) {
    throw new Recusa('servico_indisponivel');
  }
}

export async function reopenAprovacao(aprovacaoId: string, conta: Conta, dependencias: Dependencias): Promise<void> {
  const aprovacao = await requireAcao('reabrir', aprovacaoId, conta, dependencias);
  const { empresaId, usuarioId } = conta;
  const reaberta = await requireServico(
    {
      servico: 'mandatos',
      operacao: 'reabrir_aprovacao',
      chamar: () => dependencias.mandatos.reopenAprovacao({ empresaId, usuarioId, aprovacaoId }),
      toDados: (resposta) => {
        const dados = toMesmaAprovacao(aprovacao)(resposta);
        return dados?.reabertaEm ? dados : null;
      },
    },
    dependencias,
  );
  dependencias.writeRegistro({ evento: 'aprovacao_reaberta', aprovacaoId, usuarioId });
  if (!(await notifyAgente('compra_reaberta', getTentativa(dependencias), reaberta, dependencias))) {
    throw new Recusa('servico_indisponivel');
  }
}
