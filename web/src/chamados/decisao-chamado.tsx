import { Dado } from '../dado.tsx';
import { formatHoras, formatReais } from '../formatar.ts';
import type { CompraChamado, EtapaChamado, Parte } from '../tipos.ts';

type Props = { etapas: EtapaChamado[]; compras: Parte<CompraChamado[]> };

export function DecisaoChamado({ etapas, compras }: Props) {
  const decisao = etapas.findLast(({ contaDecisao }) => contaDecisao) ?? etapas.findLast(({ etapa }) => etapa === 'decisao');
  const conta = decisao?.contaDecisao;
  const diagnostico =
    compras.estado === 'disponivel' ? compras.dados.find(({ entrega }) => entrega?.diagnostico)?.entrega?.diagnostico : undefined;
  return (
    <section className="cartao cartao-escuro cartao-decisao" aria-labelledby="titulo-decisao">
      <div>
        <h2 id="titulo-decisao">Por que o agente decidiu assim</h2>
        <p>{decisao?.descricao ?? 'O agente ainda não escolheu o reparo.'}</p>
      </div>
      {conta && (
        <dl className="dados">
          <Dado nome="Se a máquina parar" valor={formatReais(conta.custoParadaCentavos)} />
          <Dado nome="Preço do reparo" valor={formatReais(conta.custoReparoCentavos)} />
          <Dado nome="Prazo do reparo" valor={formatHoras(conta.prazoHoras)} />
        </dl>
      )}
      {diagnostico && (
        <dl className="dados">
          <Dado nome="Diagnóstico" valor={diagnostico.causaProvavel} />
          <Dado nome="Certeza" valor={`${Math.round(diagnostico.confianca * 100)}%`} />
          <Dado nome="Previsão de falha" valor={formatHoras(diagnostico.diasAteFalha * 24)} />
          <Dado nome="Peça indicada" valor={diagnostico.precisaPeca ? diagnostico.codigoPeca : 'Não precisa de peça'} />
        </dl>
      )}
    </section>
  );
}
