import { requireServico } from '../call-servico.ts';
import type { Dependencias } from '../tipos.ts';

type DependenciasConversa = Pick<Dependencias, 'prazoServicoMs' | 'writeRegistro'>;

export async function callConversa<T>(operacao: string, chamar: () => Promise<T>, dependencias: DependenciasConversa): Promise<T> {
  const { valor } = await requireServico(
    { servico: 'conversa', operacao, chamar: async () => ({ valor: await chamar() }), toDados: (resposta) => resposta as { valor: T } },
    dependencias,
  );
  return valor;
}
