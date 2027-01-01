import type { Context } from 'hono';

const ERROS = {
  token_invalido: { status: 401, mensagem: 'Entre de novo para continuar.' },
  conta_sem_acesso: { status: 403, mensagem: 'Esta conta não tem acesso ao Sismo. Fale com um administrador.' },
  sem_permissao: { status: 403, mensagem: 'Só um administrador pode fazer isso.' },
  nao_encontrado: { status: 404, mensagem: 'Não encontramos o que você procura.' },
  erro_interno: { status: 500, mensagem: 'Algo deu errado. Tente de novo em instantes.' },
} as const;

export type CodigoErro = keyof typeof ERROS;

export function respondErro(contexto: Context, erro: CodigoErro) {
  const { status, mensagem } = ERROS[erro];
  return contexto.json({ erro, mensagem }, status);
}
