import type { Hono } from 'hono';
import { readCorpo } from '../read-corpo.ts';
import { requireDesenvolvedor } from '../require-acesso.ts';
import type { Ambiente, Dependencias } from '../tipos.ts';
import { changeCenario, requireDemonstracao, runComando } from './run-demonstracao.ts';

export function addRotasDemonstracao(app: Hono<Ambiente>, dependencias: Dependencias): void {
  app.get('/demonstracao', requireDesenvolvedor, (contexto) => {
    const { nome } = requireDemonstracao(contexto.get('conta'), dependencias);
    return contexto.json({ maquinaNome: nome });
  });

  app.post('/demonstracao/cenario', requireDesenvolvedor, async (contexto) => {
    requireDemonstracao(contexto.get('conta'), dependencias);
    return contexto.json({ cenario: await changeCenario(await readCorpo(contexto), dependencias) });
  });

  app.post('/demonstracao/maquina', requireDesenvolvedor, async (contexto) => {
    const maquina = requireDemonstracao(contexto.get('conta'), dependencias);
    return contexto.json(await runComando(await readCorpo(contexto), maquina, dependencias));
  });
}
