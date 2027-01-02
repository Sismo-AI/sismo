import { createMiddleware } from 'hono/factory';
import { respondErro, type CodigoErro } from './respond-erro.ts';
import type { Ambiente, Dependencias, Papel } from './tipos.ts';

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

const requirePapel = (papel: Papel, recusa: CodigoErro) =>
  createMiddleware<Ambiente>(async (contexto, next) => {
    if (contexto.get('conta').papel !== papel) return respondErro(contexto, recusa);
    return next();
  });

export const requireAdministrador = requirePapel('administrador', 'sem_permissao');
export const requireDesenvolvedor = requirePapel('desenvolvedor', 'so_desenvolvedor');
