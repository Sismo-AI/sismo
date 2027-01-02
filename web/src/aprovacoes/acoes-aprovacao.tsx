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
const AVISAR = 'Avisar o agente de novo';

export function AcoesAprovacao({ aprovacao, isAdministrador, enviando, onDecidir, onPedirDeNovo, onReabrir }: Props) {
  const [recusando, setRecusando] = useState(false);
  const { acao, valorCentavos, reabertaEm, decisaoRepetivel } = aprovacao;
  if (acao === 'pedir_de_novo') {
    return (
      <div className="acoes">
        <Botao texto="Pedir de novo" enviando={enviando} onClick={onPedirDeNovo} />
      </div>
    );
  }
  if (!isAdministrador) return acao === 'nenhuma' ? null : <p>Só um administrador da sua empresa decide esta compra.</p>;
  if (acao === 'decidir' && recusando) {
    return <FormularioRecusa enviando={enviando} onRecusar={onDecidir} onVoltar={() => setRecusando(false)} />;
  }
  return (
    <div className="acoes">
      {acao === 'decidir' && (
        <>
          <Botao texto={`Aprovar ${formatReais(valorCentavos)}`} enviando={enviando} onClick={() => onDecidir({ decisao: 'aprovar' })} />
          <Botao texto="Recusar" estilo="botao-leve" enviando={enviando} onClick={() => setRecusando(true)} />
        </>
      )}
      {acao === 'concluir' && <Botao texto="Concluir a compra" enviando={enviando} onClick={() => onDecidir({ decisao: 'aprovar' })} />}
      {acao === 'reabrir' && <Botao texto={reabertaEm ? AVISAR : 'Reabrir compra'} enviando={enviando} onClick={onReabrir} />}
      {decisaoRepetivel && (
        <Botao texto={AVISAR} estilo="botao-leve" enviando={enviando} onClick={() => onDecidir({ decisao: decisaoRepetivel })} />
      )}
    </div>
  );
}

type PropsBotao = { texto: string; estilo?: 'botao-forte' | 'botao-leve'; enviando: boolean; onClick: () => void };

const Botao = ({ texto, estilo = 'botao-forte', enviando, onClick }: PropsBotao) => (
  <button type="button" className={`botao ${estilo}`} disabled={enviando} onClick={onClick}>
    {enviando && estilo === 'botao-forte' ? AGUARDE : texto}
  </button>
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
