import { useState, type FormEvent } from 'react';
import { formatReais } from '../formatar.ts';
import type { Aprovacao, Decisao } from '../tipos.ts';

type Props = {
  aprovacao: Aprovacao;
  isAdministrador: boolean;
  enviando: boolean;
  onDecidir: (decisao: Decisao) => void;
  onPedirDeNovo: () => void;
  onReabrir: () => void;
};

const AGUARDE = 'Enviando…';

export function AcoesAprovacao({ aprovacao, isAdministrador, enviando, onDecidir, onPedirDeNovo, onReabrir }: Props) {
  const [recusando, setRecusando] = useState(false);
  const { acao, valorCentavos, reabertaEm } = aprovacao;
  if (acao === 'nenhuma') return null;
  if (acao === 'pedir_de_novo') {
    return <Botao texto="Pedir de novo" enviando={enviando} onClick={onPedirDeNovo} />;
  }
  if (!isAdministrador) return <p>Só um administrador da sua empresa decide esta compra.</p>;
  if (acao === 'reabrir') {
    return <Botao texto={reabertaEm ? 'Avisar o agente de novo' : 'Reabrir compra'} enviando={enviando} onClick={onReabrir} />;
  }
  if (acao === 'concluir') {
    return <Botao texto="Concluir a compra" enviando={enviando} onClick={() => onDecidir({ decisao: 'aprovar' })} />;
  }
  if (recusando) {
    return <FormularioRecusa enviando={enviando} onRecusar={onDecidir} onVoltar={() => setRecusando(false)} />;
  }
  return (
    <div className="acoes">
      <button type="button" className="botao botao-forte" disabled={enviando} onClick={() => onDecidir({ decisao: 'aprovar' })}>
        {enviando ? AGUARDE : `Aprovar ${formatReais(valorCentavos)}`}
      </button>
      <button type="button" className="botao botao-leve" disabled={enviando} onClick={() => setRecusando(true)}>
        Recusar
      </button>
    </div>
  );
}

const Botao = ({ texto, enviando, onClick }: { texto: string; enviando: boolean; onClick: () => void }) => (
  <div className="acoes">
    <button type="button" className="botao botao-forte" disabled={enviando} onClick={onClick}>
      {enviando ? AGUARDE : texto}
    </button>
  </div>
);

type PropsRecusa = { enviando: boolean; onRecusar: (decisao: Decisao) => void; onVoltar: () => void };

function FormularioRecusa({ enviando, onRecusar, onVoltar }: PropsRecusa) {
  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const motivoRecusa = String(new FormData(evento.currentTarget).get('motivo')).trim();
    onRecusar(motivoRecusa ? { decisao: 'recusar', motivoRecusa } : { decisao: 'recusar' });
  }
  return (
    <form className="formulario-limites" onSubmit={enviar}>
      <label className="campo">
        Motivo da recusa (opcional)
        <textarea name="motivo" maxLength={300} autoFocus />
      </label>
      <div className="acoes">
        <button type="submit" className="botao botao-forte" disabled={enviando}>
          {enviando ? AGUARDE : 'Confirmar recusa'}
        </button>
        <button type="button" className="botao botao-leve" disabled={enviando} onClick={onVoltar}>
          Voltar
        </button>
      </div>
    </form>
  );
}
