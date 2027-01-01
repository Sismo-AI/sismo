import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { findDaEmpresa } from './find-da-empresa.ts';
import { readPainel } from './read-painel.ts';
import { requireLogin } from './require-acesso.ts';
import { respondErro } from './respond-erro.ts';
import type { Ambiente, Dependencias } from './tipos.ts';
import { getTipoErro } from './write-registro.ts';

export function createApp(dependencias: Dependencias): Hono<Ambiente> {
  const { maquinas, origemDaTela, writeRegistro } = dependencias;
  const app = new Hono<Ambiente>();

  app.onError((erro, contexto) => {
    writeRegistro({ evento: 'erro_interno', rota: contexto.req.path, tipo: getTipoErro(erro) });
    return respondErro(contexto, 'erro_interno');
  });
  app.notFound((contexto) => respondErro(contexto, 'nao_encontrado'));

  app.use(cors({ origin: origemDaTela, allowHeaders: ['Authorization', 'Content-Type'], allowMethods: ['GET', 'POST', 'PATCH'] }));
  app.use(requireLogin(dependencias));

  app.get('/conta', (contexto) => {
    const { nome, email, papel } = contexto.get('conta');
    return contexto.json({ nome, email, papel });
  });

  app.get('/painel', async (contexto) => {
    const conta = contexto.get('conta');
    const maquina = maquinas.find((item) => findDaEmpresa(item, conta));
    return maquina ? contexto.json(await readPainel(maquina, dependencias)) : respondErro(contexto, 'nao_encontrado');
  });

  return app;
}
