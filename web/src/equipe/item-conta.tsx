import { useState } from 'react';
import { focar } from '../focar.ts';
import type { ClienteApi, ContaDaEquipe } from '../tipos.ts';

type Props = {
  api: ClienteApi;
  conta: ContaDaEquipe;
  isAtual: boolean;
  isUnicoAdministrador: boolean;
  onEnviar: () => void;
  onMudar: (aviso: string) => Promise<void>;
  onConferir: () => Promise<void>;
  onSessaoEncerrada: () => void;
  onPerderAcesso: () => void;
};

const NAO_ENCONTRADA = 'Esta conta não está mais na equipe.';
const SEM_RESPOSTA = 'Não tivemos resposta. Confira o papel na lista antes de tentar de novo.';

function getPergunta({ nome, papel }: ContaDaEquipe, isAtual: boolean): string {
  if (papel === 'comum') return `${nome} vai poder mudar limites, aprovar compras e cuidar das contas.`;
  const quem = isAtual ? 'Você' : nome;
  return `${quem} não vai mais poder mudar limites, aprovar compras nem cuidar das contas.`;
}

export function ItemConta({ api, conta, isAtual, isUnicoAdministrador, ...acoes }: Props) {
  const { onEnviar, onMudar, onConferir, onSessaoEncerrada, onPerderAcesso } = acoes;
  const { usuarioId, nome, email, papel } = conta;
  const [confirmando, setConfirmando] = useState(false);
  const [voltou, setVoltou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const isAdministrador = papel === 'administrador';

  async function mudar() {
    setErro('');
    setEnviando(true);
    const resposta = await api.changePapel(usuarioId, isAdministrador ? 'comum' : 'administrador');
    if ('dados' in resposta) {
      if (isAtual) return onPerderAcesso();
      await onMudar(isAdministrador ? `${nome} agora tem uma conta comum.` : `${nome} agora administra a empresa no Sismo.`);
    } else {
      if (resposta.erro === 'sessao_encerrada') return onSessaoEncerrada();
      if (resposta.erro === 'sem_acesso') return onPerderAcesso();
      await onConferir();
      setErro(resposta.erro === 'nao_encontrado' ? NAO_ENCONTRADA : (resposta.mensagem ?? SEM_RESPOSTA));
    }
    setEnviando(false);
    setConfirmando(false);
  }

  function abrir() {
    onEnviar();
    setVoltou(false);
    setErro('');
    setConfirmando(true);
  }

  function voltar() {
    setVoltou(true);
    setConfirmando(false);
  }

  return (
    <article className="conta" aria-label={nome}>
      <div className="conta-dados">
        <h3>
          {nome}
          {isAtual && ' (você)'}
        </h3>
        <p>{email}</p>
        <p>
          <strong>{isAdministrador ? 'Administrador' : 'Conta comum'}</strong>
        </p>
      </div>
      {erro && (
        <p role="alert" className="erro-formulario" tabIndex={-1} ref={focar}>
          {erro}
        </p>
      )}
      {isUnicoAdministrador && <p>A empresa precisa de um administrador. Para mudar este papel, escolha outro antes.</p>}
      {!isUnicoAdministrador && !confirmando && (
        <div className="acoes">
          <button type="button" className="botao botao-leve" onClick={abrir} autoFocus={voltou}>
            {isAdministrador ? 'Tirar administração' : 'Tornar administrador'}
          </button>
        </div>
      )}
      {!isUnicoAdministrador && confirmando && (
        <div className="confirmar">
          <p tabIndex={-1} ref={focar}>
            {getPergunta(conta, isAtual)}
          </p>
          <div className="acoes">
            <button type="button" className="botao botao-forte" disabled={enviando} onClick={mudar}>
              {enviando ? 'Enviando…' : 'Confirmar'}
            </button>
            <button type="button" className="botao botao-leve" disabled={enviando} onClick={voltar}>
              Voltar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
