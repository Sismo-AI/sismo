import {
  AdminCreateUserCommand,
  AdminGetUserCommand,
  type AttributeType,
  type CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { ServicoAcesso } from '../tipos.ts';

type Opcoes = { userPoolId: string; prazoMs: number };

const SENHA_PENDENTE = 'FORCE_CHANGE_PASSWORD';

const isErro = (erro: unknown, nome: string): boolean => erro instanceof Error && erro.name === nome;

function getAtributo(atributos: AttributeType[] | undefined, nome: string): string {
  const valor = atributos?.find(({ Name }) => Name === nome)?.Value;
  if (!valor) throw new Error(`O Cognito não devolveu ${nome}.`);
  return valor;
}

export function createServicoAcesso(
  cliente: Pick<CognitoIdentityProviderClient, 'send'>,
  { userPoolId: UserPoolId, prazoMs }: Opcoes,
): ServicoAcesso {
  const getOpcoes = () => ({ abortSignal: AbortSignal.timeout(prazoMs) });

  return {
    async createAcesso({ empresaId, email }) {
      const opcoes = getOpcoes();
      const criar = new AdminCreateUserCommand({
        UserPoolId,
        Username: email,
        UserAttributes: [
          { Name: 'email', Value: email },
          { Name: 'email_verified', Value: 'true' },
          { Name: 'custom:empresaId', Value: empresaId },
        ],
        DesiredDeliveryMediums: ['EMAIL'],
      });
      try {
        const { User } = await cliente.send(criar, opcoes);
        return { usuarioId: getAtributo(User?.Attributes, 'sub'), empresaId, isNovo: true, isSenhaPendente: true };
      } catch (erro) {
        if (isErro(erro, 'InvalidParameterException')) return 'email_recusado';
        if (!isErro(erro, 'UsernameExistsException')) throw erro;
      }
      const usuario = await cliente.send(new AdminGetUserCommand({ UserPoolId, Username: email }), opcoes);
      return {
        usuarioId: getAtributo(usuario.UserAttributes, 'sub'),
        empresaId: getAtributo(usuario.UserAttributes, 'custom:empresaId'),
        isNovo: false,
        isSenhaPendente: usuario.UserStatus === SENHA_PENDENTE,
      };
    },

    async sendSenha(email) {
      const reenviar = new AdminCreateUserCommand({
        UserPoolId,
        Username: email,
        MessageAction: 'RESEND',
        DesiredDeliveryMediums: ['EMAIL'],
      });
      await cliente.send(reenviar, getOpcoes());
    },
  };
}
