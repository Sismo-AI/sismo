import { requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Conta, ContaDaEquipe, Dependencias, ResultadoPapel } from '../tipos.ts';
import { findContaDaEquipe } from './read-equipe.ts';
import { toPapel } from './to-pedido.ts';

export async function changePapel(
  autor: Conta,
  { usuarioId, corpo }: { usuarioId: string; corpo: unknown },
  dependencias: Dependencias,
): Promise<ContaDaEquipe> {
  const { empresaId } = autor;
  const papel = toPapel(corpo);
  const conta = await findContaDaEquipe(empresaId, usuarioId, dependencias);
  if (conta.papel === papel) return conta;
  const resultado = await requireServico(
    {
      servico: 'contas',
      operacao: 'changePapel',
      chamar: () => dependencias.equipe.changePapel({ empresaId, usuarioId, papel }),
      toDados: (resposta) => resposta as ResultadoPapel,
    },
    dependencias,
  );
  if (resultado !== 'mudou') throw new Recusa(resultado);
  dependencias.writeRegistro({ evento: 'papel_mudou', empresaId, usuarioId, papel, autorId: autor.usuarioId });
  return { ...conta, papel };
}
