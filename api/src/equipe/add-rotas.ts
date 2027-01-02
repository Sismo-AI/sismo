import type { Hono } from 'hono';
import { readCorpo } from '../read-corpo.ts';
import { requireAdministrador } from '../require-acesso.ts';
import type { Ambiente, Dependencias } from '../tipos.ts';
import { changePapel } from './change-papel.ts';
import { createConta } from './create-conta.ts';
import { readEquipe, toResposta } from './read-equipe.ts';

export function addRotasEquipe(app: Hono<Ambiente>, dependencias: Dependencias): void {
  app.get('/equipe', requireAdministrador, async (contexto) =>
    contexto.json({ contas: await readEquipe(contexto.get('conta'), dependencias) }),
  );

  app.post('/equipe', requireAdministrador, async (contexto) => {
    const { conta, senhaEnviada } = await createConta(contexto.get('conta'), await readCorpo(contexto), dependencias);
    return contexto.json({ conta: toResposta(conta), senhaEnviada }, 201);
  });

  app.patch('/equipe/:id', requireAdministrador, async (contexto) => {
    const pedido = { usuarioId: contexto.req.param('id'), corpo: await readCorpo(contexto) };
    return contexto.json({ conta: toResposta(await changePapel(contexto.get('conta'), pedido, dependencias)) });
  });
}
