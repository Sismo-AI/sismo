import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Acesso } from '../tipos.ts';
import { Campo } from './campo.tsx';

const REGRA = 'Use pelo menos 8 caracteres, com letra maiúscula, letra minúscula, número e símbolo.';

type Props = { acesso: Acesso; onEntrar: () => void; onRecomecar: () => void };

export function FormularioSenha({ acesso, onEntrar, onRecomecar }: Props) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  useEffect(() => titulo.current?.focus(), []);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const dados = new FormData(evento.currentTarget);
    const [senha, repetida] = [String(dados.get('senha')), String(dados.get('repetida'))];
    if (!senha) return setErro('Escolha uma senha.');
    if (senha !== repetida) return setErro('As duas senhas precisam ser iguais.');
    setErro('');
    setEnviando(true);
    const resultado = await acesso.defineSenha(senha);
    setEnviando(false);
    if (resultado === 'dentro') return onEntrar();
    if (resultado === 'prazo_vencido') return onRecomecar();
    setErro(resultado === 'senha_fraca' ? `Essa senha é fraca. ${REGRA}` : 'Não conseguimos salvar agora. Tente de novo em instantes.');
  }

  return (
    <form className="formulario sobe" onSubmit={enviar} noValidate>
      <h2 ref={titulo} tabIndex={-1}>
        Crie sua senha
      </h2>
      <p id="regra-senha">A senha que você recebeu por e-mail é temporária. {REGRA}</p>
      <Campo rotulo="Nova senha" name="senha" type="password" autoComplete="new-password" aria-describedby="regra-senha" />
      <Campo rotulo="Repita a nova senha" name="repetida" type="password" autoComplete="new-password" />
      {erro && (
        <p role="alert" className="erro-formulario">
          {erro}
        </p>
      )}
      <button type="submit" aria-disabled={enviando}>
        {enviando ? 'Salvando…' : 'Salvar e entrar'}
      </button>
    </form>
  );
}
