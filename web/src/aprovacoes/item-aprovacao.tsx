import { useState } from 'react';
import { focar } from '../focar.ts';
import { formatInstante, formatReais } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { Aprovacao, ClienteApi, Decisao, Resposta } from '../tipos.ts';
import { AcoesAprovacao } from './acoes-aprovacao.tsx';
import { getSituacaoAprovacao, getTextoDecisao } from './get-situacao-aprovacao.ts';

type Props = {
  api: ClienteApi;
  aprovacao: Aprovacao;
  agora: string;
  isAdministrador: boolean;
  onMudar: () => Promise<void>;
  onSessaoEncerrada: () => void;
};

const MOTIVOS: Record<Aprovacao['motivo'], string> = {
  acima_do_limite_por_compra: 'O valor passa do limite por compra.',
  orcamento_excedido: 'O valor passa do que resta do orçamento.',
};
const SEM_RESPOSTA = 'Não tivemos resposta. Confira como a compra está antes de tentar de novo.';

export function ItemAprovacao({ api, aprovacao, agora, isAdministrador, onMudar, onSessaoEncerrada }: Props) {
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const { aprovacaoId, descricao, valorCentavos, fornecedorNome, maquinaNome, motivo, criadaEm, motivoRecusa } = aprovacao;
  const situacao = getSituacaoAprovacao(aprovacao, agora);
  const titulo = `titulo-${aprovacaoId}`;

  async function enviar<T>(pedido: Promise<Resposta<T>>, getTexto: (dados: T) => string) {
    setAviso('');
    setEnviando(true);
    const resposta = await pedido;
    if ('dados' in resposta) setAviso(getTexto(resposta.dados));
    else if (resposta.erro === 'sessao_encerrada') return onSessaoEncerrada();
    else if (resposta.erro === 'sem_acesso') setAviso('Só um administrador pode fazer isso.');
    else if (resposta.erro === 'nao_encontrado') setAviso('Esta compra não foi encontrada.');
    else setAviso(resposta.mensagem ?? SEM_RESPOSTA);
    await onMudar();
    setEnviando(false);
  }

  return (
    <article className="cartao cartao-livre aprovacao" aria-labelledby={titulo}>
      <p className={`selo selo-${situacao.selo}`}>
        <Icone nome={situacao.icone} /> {situacao.nome}
      </p>
      <div className="aprovacao-topo">
        <h2 id={titulo}>{descricao}</h2>
        <p className="aprovacao-valor">{formatReais(valorCentavos)}</p>
      </div>
      <p>{situacao.texto}</p>
      <dl className="dados">
        <Dado nome="Fornecedor" valor={fornecedorNome} />
        <Dado nome="Máquina" valor={maquinaNome} />
        <Dado nome="Por que precisa de aprovação" valor={MOTIVOS[motivo]} />
        <Dado nome="Pedida" valor={formatInstante(criadaEm, new Date(agora))} />
        {motivoRecusa && <Dado nome="Motivo da recusa" valor={motivoRecusa} />}
      </dl>
      <AcoesAprovacao
        aprovacao={aprovacao}
        isAdministrador={isAdministrador}
        enviando={enviando}
        onDecidir={(decisao: Decisao) => void enviar(api.decideAprovacao(aprovacaoId, decisao), getTextoDecisao)}
        onPedirDeNovo={() => void enviar(api.requestAgain(aprovacaoId), () => 'Pedido enviado. O agente vai conferir o preço de novo.')}
        onReabrir={() => void enviar(api.reopenAprovacao(aprovacaoId), () => 'Compra reaberta. O agente já foi avisado.')}
      />
      <div role="status">
        {aviso && (
          <p className="aviso" tabIndex={-1} ref={focar}>
            {aviso}
          </p>
        )}
      </div>
    </article>
  );
}

const Dado = ({ nome, valor }: { nome: string; valor: string }) => (
  <div>
    <dt>{nome}</dt>
    <dd>{valor}</dd>
  </div>
);
