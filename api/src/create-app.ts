import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { addRotasAprovacoes } from './aprovacoes/add-rotas.ts';
import { addRotasAutorizacoes } from './autorizacoes/add-rotas.ts';
import { addRotasChamados } from './chamados/add-rotas.ts';
import { addRotasChat } from './chat/add-rotas.ts';
import { addRotasDemonstracao } from './demonstracao/add-rotas.ts';
import { addRotasEquipe } from './equipe/add-rotas.ts';
import { readPainel } from './read-painel.ts';
import { Recusa } from './recusa.ts';
import { requireLogin } from './require-acesso.ts';
import { respondErro } from './respond-erro.ts';
import type { Ambiente, Dependencias } from './tipos.ts';
import { getTipoErro } from './write-registro.ts';

export function createApp(dependencias: Dependencias): Hono<Ambiente> {
  const { origemDaTela, writeRegistro } = dependencias;
  const app = new Hono<Ambiente>();

  app.onError((erro, contexto) => {
    if (erro instanceof Recusa) return respondErro(contexto, erro.codigo);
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

  app.get('/painel', async (contexto) => contexto.json(await readPainel(contexto.get('conta'), dependencias)));

  addRotasChamados(app, dependencias);
  addRotasChat(app, dependencias);
  addRotasAutorizacoes(app, dependencias);
  addRotasAprovacoes(app, dependencias);
  addRotasEquipe(app, dependencias);
  addRotasDemonstracao(app, dependencias);

  return app;
}
