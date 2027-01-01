import { createMiddleware } from 'hono/factory';
import { respondErro } from './respond-erro.ts';
import type { Ambiente, Dependencias } from './tipos.ts';

const CABECALHO = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

export const requireLogin = ({ verifyToken, contas }: Pick<Dependencias, 'verifyToken' | 'contas'>) =>
  createMiddleware<Ambiente>(async (contexto, next) => {
    const token = CABECALHO.exec(contexto.req.header('Authorization') ?? '')?.[1];
    if (!token) return respondErro(contexto, 'token_invalido');
    const login = await verifyToken(token);
    if ('erro' in login) return respondErro(contexto, login.erro);
    const conta = await contas.getConta(login.identidade);
    if (!conta) return respondErro(contexto, 'conta_sem_acesso');
    contexto.set('conta', conta);
    return next();
  });

export const requireAdministrador = createMiddleware<Ambiente>(async (contexto, next) => {
  if (contexto.get('conta').papel !== 'administrador') return respondErro(contexto, 'sem_permissao');
  return next();
});
