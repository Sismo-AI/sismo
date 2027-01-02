import { useState, type FormEvent } from 'react';
import type { Acesso } from '../tipos.ts';
import { Campo } from './campo.tsx';

const MENSAGENS = {
  recusada: 'E-mail ou senha incorretos. Se a senha é temporária, ela pode ter vencido.',
  bloqueada: 'Esta conta ainda não pode entrar. Fale com um administrador da sua empresa.',
  indisponivel: 'Não conseguimos entrar agora. Tente de novo em instantes.',
};

type Props = { acesso: Acesso; aviso?: string | undefined; onEntrar: () => void; onPedirSenha: () => void };

export function FormularioEntrada({ acesso, aviso, onEntrar, onPedirSenha }: Props) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const dados = new FormData(evento.currentTarget);
    const [email, senha] = [String(dados.get('email')).trim(), String(dados.get('senha'))];
    if (!email || !senha) return setErro('Preencha e-mail e senha.');
    setErro('');
    setEnviando(true);
    const resultado = await acesso.startSessao(email, senha);
    setEnviando(false);
    if (resultado === 'dentro') onEntrar();
    else if (resultado === 'nova_senha') onPedirSenha();
    else setErro(MENSAGENS[resultado]);
  }

  return (
    <form className="formulario sobe" onSubmit={enviar} noValidate>
      <h2>Entrar</h2>
      {aviso && !erro && (
        <p role="status" className="aviso">
          {aviso}
        </p>
      )}
      <Campo rotulo="E-mail" name="email" type="email" autoComplete="username" placeholder="voce@fabrica.exemplo" />
      <Campo rotulo="Senha" name="senha" type="password" autoComplete="current-password" />
      {erro && (
        <p role="alert" className="erro-formulario">
          {erro}
        </p>
      )}
      <button type="submit" aria-disabled={enviando}>
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  );
}
