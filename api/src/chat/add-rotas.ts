import type { Hono } from 'hono';
import { readCorpo } from '../read-corpo.ts';
import type { Ambiente, Dependencias } from '../tipos.ts';
import { readMensagens, sendMensagem } from './send-mensagem.ts';

export function addRotasChat(app: Hono<Ambiente>, dependencias: Dependencias): void {
  app.get('/chamados/:chamadoId/mensagens', async (contexto) =>
    contexto.json({ mensagens: await readMensagens(contexto.req.param('chamadoId'), contexto.get('conta'), dependencias) }),
  );

  app.post('/chamados/:chamadoId/mensagens', async (contexto) => {
    const corpo = await readCorpo(contexto);
    return contexto.json({ mensagem: await sendMensagem(contexto.req.param('chamadoId'), corpo, contexto.get('conta'), dependencias) });
  });
}
