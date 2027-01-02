import type { Conta, RepositorioEquipe, ServicoAcesso } from '../../src/tipos.ts';

type Usuario = { usuarioId: string; empresaId: string | null; isSenhaPendente: boolean };

export function createEquipeNaMemoria(contas: Conta[]): RepositorioEquipe {
  const countAdministradores = (empresaId: string) =>
    contas.filter((conta) => conta.empresaId === empresaId && conta.papel === 'administrador').length;
  return {
    async createConta(conta) {
      if (contas.some((item) => item.empresaId === conta.empresaId && item.usuarioId === conta.usuarioId)) return 'ja_existe';
      contas.push(conta);
      return 'criada';
    },
    async changePapel({ empresaId, usuarioId, papel }) {
      const conta = contas.find((item) => item.empresaId === empresaId && item.usuarioId === usuarioId);
      if (!conta || conta.papel === papel || conta.papel === 'desenvolvedor') return 'equipe_mudou';
      if (papel === 'comum' && countAdministradores(empresaId) < 2) return 'ultimo_administrador';
      conta.papel = papel;
      return 'mudou';
    },
  };
}

export function createAcessoNaMemoria(contas: Conta[], senhas: string[] = []) {
  const usuarios = new Map<string, Usuario>(
    contas.map(({ email, usuarioId, empresaId }) => [email, { usuarioId, empresaId, isSenhaPendente: false }]),
  );
  const acesso: ServicoAcesso = {
    async createAcesso({ empresaId, email }) {
      const existente = usuarios.get(email);
      if (existente) return { ...existente, isNovo: false };
      const novo = { usuarioId: `usu-${email.split('@')[0]}`, empresaId, isSenhaPendente: true };
      usuarios.set(email, novo);
      senhas.push(email);
      return { ...novo, isNovo: true };
    },
    sendSenha: async (email) => void senhas.push(email),
  };
  return { acesso, usuarios, senhas };
}
