import { Amplify } from 'aws-amplify';
import { confirmSignIn, fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito';
import { sessionStorage } from 'aws-amplify/utils';
import type { Acesso, ResultadoEntrada, ResultadoSenha } from '../tipos.ts';

const RECUSADAS = ['NotAuthorizedException', 'UserNotFoundException'];
const BLOQUEADAS = ['CONFIRM_SIGN_UP', 'RESET_PASSWORD'];

const getNomeErro = (erro: unknown): string => (erro instanceof Error ? erro.name : '');

export function createAcessoCognito({ userPoolId, clientId }: { userPoolId: string; clientId: string }): Acesso {
  Amplify.configure({ Auth: { Cognito: { userPoolId, userPoolClientId: clientId } } });
  cognitoUserPoolsTokenProvider.setKeyValueStorage(sessionStorage);

  const getToken = async () => {
    try {
      return (await fetchAuthSession()).tokens?.idToken?.toString() ?? null;
    } catch (erro) {
      if (RECUSADAS.includes(getNomeErro(erro))) return null;
      throw erro;
    }
  };

  return {
    getToken,

    hasSessao: () =>
      getToken().then(
        (token) => token !== null,
        () => true,
      ),

    async startSessao(email, senha): Promise<ResultadoEntrada> {
      try {
        await signOut();
        const { isSignedIn, nextStep } = await signIn({ username: email, password: senha });
        if (isSignedIn) return 'dentro';
        if (nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_NEW_PASSWORD_REQUIRED') return 'nova_senha';
        return BLOQUEADAS.includes(nextStep.signInStep) ? 'bloqueada' : 'indisponivel';
      } catch (erro) {
        return RECUSADAS.includes(getNomeErro(erro)) ? 'recusada' : 'indisponivel';
      }
    },

    async defineSenha(senha): Promise<ResultadoSenha> {
      try {
        return (await confirmSignIn({ challengeResponse: senha })).isSignedIn ? 'dentro' : 'indisponivel';
      } catch (erro) {
        const nome = getNomeErro(erro);
        if (nome === 'InvalidPasswordException') return 'senha_fraca';
        return RECUSADAS.includes(nome) || nome === 'SignInException' ? 'prazo_vencido' : 'indisponivel';
      }
    },

    endSessao: () => signOut(),
  };
}
