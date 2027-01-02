import type { ClienteApi, Conta, ContaCriada, ContaDaEquipe, Resposta } from '../tipos.ts';

type Opcoes = { contas: Conta[]; getEmail: () => Promise<string | null>; isForaDoAr: () => boolean };
type Equipe = Pick<ClienteApi, 'getConta' | 'listEquipe' | 'createConta' | 'changePapel'>;

const toUsuarioId = (email: string): string => `usu-${email.split('@')[0]}`;
const isDaEquipe = ({ papel }: Conta): boolean => papel !== 'desenvolvedor';
const toContaDaEquipe = ({ nome, email, papel }: Conta): ContaDaEquipe => ({
  usuarioId: toUsuarioId(email),
  nome,
  email,
  papel: papel === 'administrador' ? 'administrador' : 'comum',
});

export function createEquipeSimulada({ contas: iniciais, getEmail, isForaDoAr }: Opcoes): Equipe {
  let contas = iniciais;
  const findConta = async () => {
    const email = await getEmail();
    return contas.find((conta) => conta.email === email);
  };
  async function respond<T>(getResposta: () => Resposta<T>): Promise<Resposta<T>> {
    if (isForaDoAr()) return { erro: 'indisponivel' };
    return (await findConta())?.papel === 'administrador' ? getResposta() : { erro: 'sem_acesso' };
  }
  return {
    async getConta() {
      const conta = await findConta();
      return conta ? { dados: conta } : { erro: 'sessao_encerrada' };
    },
    listEquipe: () =>
      respond(() => ({
        dados: {
          contas: contas
            .filter(isDaEquipe)
            .map(toContaDaEquipe)
            .toSorted((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
        },
      })),
    createConta: (pedido) =>
      respond<ContaCriada>(() => {
        const email = pedido.email.toLowerCase();
        if (contas.some((conta) => conta.email === email)) {
          return { erro: 'recusado', mensagem: 'Este e-mail já tem uma conta. Use outro.' };
        }
        const conta = { ...pedido, email };
        contas = [...contas, conta];
        return { dados: { conta: toContaDaEquipe(conta), senhaEnviada: true } };
      }),
    changePapel: (usuarioId, papel) =>
      respond<{ conta: ContaDaEquipe }>(() => {
        const conta = contas.find(({ email }) => toUsuarioId(email) === usuarioId);
        if (!conta) return { erro: 'nao_encontrado' };
        const administradores = contas.filter((item) => item.papel === 'administrador');
        if (papel === 'comum' && administradores.every((item) => item === conta)) {
          return { erro: 'recusado', mensagem: 'A empresa precisa de pelo menos um administrador. Escolha outro antes.' };
        }
        contas = contas.map((item) => (item === conta ? { ...item, papel } : item));
        return { dados: { conta: toContaDaEquipe({ ...conta, papel }) } };
      }),
  };
}
