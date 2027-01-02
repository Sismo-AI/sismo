import { useState, type FormEvent } from 'react';
import { Campo } from '../acesso/campo.tsx';
import type { ClienteApi, PedidoConta } from '../tipos.ts';

type Props = {
  api: ClienteApi;
  onEnviar: () => void;
  onCriar: (aviso: string) => Promise<void>;
  onConferir: () => Promise<void>;
  onSessaoEncerrada: () => void;
  onPerderAcesso: () => void;
};

const SEM_RESPOSTA = 'Não tivemos resposta. Se a conta não estiver na lista, tente de novo com os mesmos dados.';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readPedido(dados: FormData): PedidoConta | { mensagem: string } {
  const nome = String(dados.get('nome')).trim();
  const email = String(dados.get('email')).trim();
  if (!nome) return { mensagem: 'Escreva o nome da pessoa.' };
  if (!EMAIL.test(email)) return { mensagem: 'Escreva um e-mail válido, como nome@empresa.com.' };
  return { nome, email, papel: dados.has('administrador') ? 'administrador' : 'comum' };
}

export function FormularioConta({ api, onEnviar, onCriar, onConferir, onSessaoEncerrada, onPerderAcesso }: Props) {
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const formulario = evento.currentTarget;
    onEnviar();
    const pedido = readPedido(new FormData(formulario));
    if ('mensagem' in pedido) return setErro(pedido.mensagem);
    setErro('');
    setEnviando(true);
    const resposta = await api.createConta(pedido);
    if ('dados' in resposta) {
      const { conta, senhaEnviada } = resposta.dados;
      formulario.reset();
      const entrada = senhaEnviada ? `Uma senha temporária foi enviada para ${conta.email}.` : 'A pessoa entra com a senha que já criou.';
      await onCriar(`Conta de ${conta.nome} criada. ${entrada}`);
    } else {
      if (resposta.erro === 'sessao_encerrada') return onSessaoEncerrada();
      if (resposta.erro === 'sem_acesso') return onPerderAcesso();
      if (!resposta.mensagem) await onConferir();
      setErro(resposta.mensagem ?? SEM_RESPOSTA);
    }
    setEnviando(false);
  }

  return (
    <form className="formulario-limites" onSubmit={enviar} noValidate>
      <h2 id="titulo-conta-nova">Criar conta</h2>
      <p>A pessoa recebe uma senha temporária por e-mail e cria a própria no primeiro acesso.</p>
      <Campo rotulo="Nome" name="nome" autoComplete="off" maxLength={80} readOnly={enviando} />
      <Campo rotulo="E-mail" name="email" type="email" autoComplete="off" maxLength={254} readOnly={enviando} />
      <fieldset className="opcoes">
        <legend>Permissão</legend>
        <label>
          <input type="checkbox" name="administrador" />
          Administrador: muda limites, aprova compras e cuida das contas
        </label>
      </fieldset>
      {erro && (
        <p role="alert" className="erro-formulario">
          {erro}
        </p>
      )}
      <button type="submit" className="botao botao-forte" disabled={enviando}>
        {enviando ? 'Criando…' : 'Criar conta'}
      </button>
    </form>
  );
}
