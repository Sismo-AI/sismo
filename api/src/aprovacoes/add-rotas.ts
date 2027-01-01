import type { Hono } from 'hono';
import { readCorpo } from '../read-corpo.ts';
import { requireAdministrador } from '../require-acesso.ts';
import type { Ambiente, Dependencias } from '../tipos.ts';
import { decideAprovacao, toDecisao } from './decide-aprovacao.ts';
import { readAprovacoes } from './read-aprovacoes.ts';
import { reopenAprovacao, requestAgain } from './retry-aprovacao.ts';

export function addRotasAprovacoes(app: Hono<Ambiente>, dependencias: Dependencias): void {
  app.get('/aprovacoes', async (contexto) =>
    contexto.json({
      agora: dependencias.getAgora().toISOString(),
      aprovacoes: await readAprovacoes(contexto.get('conta'), dependencias),
    }),
  );

  app.post('/aprovacoes/:aprovacaoId/decisao', requireAdministrador, async (contexto) => {
    const decisao = toDecisao(await readCorpo(contexto));
    return contexto.json(await decideAprovacao(contexto.req.param('aprovacaoId'), decisao, contexto.get('conta'), dependencias));
  });

  app.post('/aprovacoes/:aprovacaoId/pedir-de-novo', async (contexto) => {
    await requestAgain(contexto.req.param('aprovacaoId'), contexto.get('conta'), dependencias);
    return contexto.json({ agenteAvisado: true }, 202);
  });

  app.post('/aprovacoes/:aprovacaoId/reabrir', requireAdministrador, async (contexto) => {
    await reopenAprovacao(contexto.req.param('aprovacaoId'), contexto.get('conta'), dependencias);
    return contexto.json({ agenteAvisado: true }, 202);
  });
}
