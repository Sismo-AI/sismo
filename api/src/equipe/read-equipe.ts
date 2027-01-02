import { requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Conta, ContaDaEquipe, Dependencias } from '../tipos.ts';

const isDaEquipe = (conta: Conta): conta is ContaDaEquipe => conta.papel !== 'desenvolvedor';

export const toResposta = ({ usuarioId, nome, email, papel }: ContaDaEquipe) => ({ usuarioId, nome, email, papel });

export async function readEquipe({ empresaId }: Conta, dependencias: Dependencias) {
  const contas = await requireServico(
    {
      servico: 'contas',
      operacao: 'listContas',
      chamar: () => dependencias.contas.listContas(empresaId),
      toDados: (lista) => lista as Conta[],
    },
    dependencias,
  );
  return contas
    .filter(isDaEquipe)
    .toSorted((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map(toResposta);
}

export async function findConta(empresaId: string, usuarioId: string, dependencias: Dependencias): Promise<Conta | null> {
  const { conta } = await requireServico(
    {
      servico: 'contas',
      operacao: 'getConta',
      chamar: async () => ({ conta: await dependencias.contas.getConta({ empresaId, usuarioId }) }),
      toDados: (resposta) => resposta as { conta: Conta | null },
    },
    dependencias,
  );
  return conta;
}

export async function findContaDaEquipe(empresaId: string, usuarioId: string, dependencias: Dependencias): Promise<ContaDaEquipe> {
  const conta = await findConta(empresaId, usuarioId, dependencias);
  if (!conta || !isDaEquipe(conta)) throw new Recusa('nao_encontrado');
  return conta;
}
