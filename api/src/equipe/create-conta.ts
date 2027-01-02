import { requireServico } from '../call-servico.ts';
import { PRAZO_ACESSO_MS } from '../configuracao.ts';
import { Recusa } from '../recusa.ts';
import type { AcessoCriado, Conta, ContaDaEquipe, Dependencias } from '../tipos.ts';
import { findConta } from './read-equipe.ts';
import { toPedidoConta } from './to-pedido.ts';

type ContaCriada = { conta: ContaDaEquipe; senhaEnviada: boolean };

export async function createConta(autor: Conta, corpo: unknown, dependencias: Dependencias): Promise<ContaCriada> {
  const { empresaId } = autor;
  const pedido = toPedidoConta(corpo);
  const acesso = await requireServico(
    {
      servico: 'acesso',
      operacao: 'createAcesso',
      chamar: () => dependencias.acesso.createAcesso({ empresaId, email: pedido.email }),
      toDados: (resposta) => resposta as AcessoCriado | 'email_recusado',
      prazoMs: PRAZO_ACESSO_MS,
    },
    dependencias,
  );
  if (acesso === 'email_recusado') {
    dependencias.writeRegistro({ evento: 'cognito_recusou_cadastro', empresaId, autorId: autor.usuarioId });
    throw new Recusa('email_invalido');
  }
  if (!acesso.isNovo) await resumeAcesso(acesso, { empresaId, email: pedido.email }, dependencias);

  const conta: ContaDaEquipe = { ...pedido, empresaId, usuarioId: acesso.usuarioId };
  const resultado = await requireServico(
    {
      servico: 'contas',
      operacao: 'createConta',
      chamar: () => dependencias.equipe.createConta(conta),
      toDados: (resposta) => resposta as 'criada' | 'ja_existe',
    },
    dependencias,
  );
  if (resultado === 'ja_existe') throw new Recusa('email_em_uso');
  dependencias.writeRegistro({
    evento: 'conta_criada',
    empresaId,
    usuarioId: conta.usuarioId,
    papel: conta.papel,
    autorId: autor.usuarioId,
  });
  return { conta, senhaEnviada: acesso.isSenhaPendente };
}

async function resumeAcesso(
  acesso: AcessoCriado,
  { empresaId, email }: { empresaId: string; email: string },
  dependencias: Dependencias,
): Promise<void> {
  if (acesso.empresaId !== empresaId) throw new Recusa('email_em_uso');
  if (await findConta(empresaId, acesso.usuarioId, dependencias)) throw new Recusa('email_em_uso');
  if (!acesso.isSenhaPendente) return;
  await requireServico(
    {
      servico: 'acesso',
      operacao: 'sendSenha',
      chamar: async () => ({ resposta: await dependencias.acesso.sendSenha(email) }),
      toDados: () => true,
      prazoMs: PRAZO_ACESSO_MS,
    },
    dependencias,
  );
}
