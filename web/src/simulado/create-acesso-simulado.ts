import type { Acesso } from '../tipos.ts';

const CHAVE = 'sismo-simulado';

export function createAcessoSimulado(contas: string[]): Acesso {
  let esperandoSenha = '';
  const entrar = (email: string) => {
    sessionStorage.setItem(CHAVE, email);
    return 'dentro' as const;
  };
  return {
    hasSessao: async () => sessionStorage.getItem(CHAVE) !== null,
    getToken: async () => sessionStorage.getItem(CHAVE),
    async startSessao(email, senha) {
      if (!contas.includes(email) || senha === 'errada') return 'recusada';
      if (!email.startsWith('nova@')) return entrar(email);
      esperandoSenha = email;
      return 'nova_senha';
    },
    defineSenha: async (senha) => (senha.length < 8 ? 'senha_fraca' : entrar(esperandoSenha)),
    endSessao: async () => sessionStorage.removeItem(CHAVE),
  };
}
