import type { Hono } from 'hono';
import type { Ambiente, Dependencias } from '../tipos.ts';
import { readChamado, readChamados } from './read-chamado.ts';

export function addRotasChamados(app: Hono<Ambiente>, dependencias: Dependencias): void {
  app.get('/chamados', async (contexto) => contexto.json({ chamados: await readChamados(contexto.get('conta'), dependencias) }));

  app.get('/chamados/:chamadoId', async (contexto) =>
    contexto.json(await readChamado(contexto.req.param('chamadoId'), contexto.get('conta'), dependencias)),
  );
}
