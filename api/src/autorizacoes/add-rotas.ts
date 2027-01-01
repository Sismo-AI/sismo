import type { Hono } from 'hono';
import { readCorpo } from '../read-corpo.ts';
import { requireAdministrador } from '../require-acesso.ts';
import type { Ambiente, Dependencias } from '../tipos.ts';
import { createAutorizacao } from './create-autorizacao.ts';
import { readFornecedores, readLimites, requireMaquina } from './read-autorizacao.ts';

export function addRotasAutorizacoes(app: Hono<Ambiente>, dependencias: Dependencias): void {
  app.get('/autorizacao', async (contexto) => {
    const maquina = requireMaquina(contexto.req.query('maquinaId'), contexto.get('conta'), dependencias.maquinas);
    return contexto.json(await readLimites(maquina, dependencias));
  });

  app.get('/fornecedores', async (contexto) =>
    contexto.json({ fornecedores: await readFornecedores(contexto.get('conta'), dependencias) }),
  );

  app.post('/autorizacao', requireAdministrador, async (contexto) => {
    const autorizacao = await createAutorizacao(await readCorpo(contexto), contexto.get('conta'), dependencias);
    return contexto.json({ autorizacao }, 201);
  });
}
