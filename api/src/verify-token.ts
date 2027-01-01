import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { FetchError, JwksNotAvailableInCacheError, WaitPeriodNotYetEndedJwkError } from 'aws-jwt-verify/error';
import type { ResultadoLogin, VerificadorToken } from './tipos.ts';

const EMPRESA_ID = /^emp-[a-z0-9-]{1,60}$/;
const FALHAS_DO_COGNITO = [FetchError, JwksNotAvailableInCacheError, WaitPeriodNotYetEndedJwkError];

type Verificador = { verify: (token: string) => Promise<Record<string, unknown>> };
type Configuracao = { userPoolId: string; clientId: string };

export const createVerificadorCognito = ({ userPoolId, clientId }: Configuracao) =>
  CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'id' });

function getIdentidade(conteudo: Record<string, unknown>): ResultadoLogin {
  const empresaId = conteudo['custom:empresaId'];
  const usuarioId = conteudo.sub;
  if (typeof empresaId !== 'string' || !EMPRESA_ID.test(empresaId)) return { erro: 'token_invalido' };
  if (typeof usuarioId !== 'string' || usuarioId === '') return { erro: 'token_invalido' };
  return { identidade: { empresaId, usuarioId } };
}

export function createVerifyToken(verificador: Verificador): VerificadorToken {
  return async (token) => {
    try {
      return getIdentidade(await verificador.verify(token));
    } catch (erro) {
      if (FALHAS_DO_COGNITO.some((falha) => erro instanceof falha)) throw erro;
      return { erro: 'token_invalido' };
    }
  };
}
