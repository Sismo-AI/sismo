import { formatData, formatReais } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { Limites } from '../tipos.ts';

const Situacao = ({ texto }: { texto: string }) => (
  <p className="selo selo-problema">
    <Icone nome="alerta" /> {texto}
  </p>
);

export function ResumoLimites({ limites: { autorizacao, gastos } }: { limites: Limites }) {
  if (!autorizacao) return <Situacao texto="Sem limites definidos: o agente não pode comprar para esta máquina." />;
  const { limitePorCompraCentavos, orcamentoTotalCentavos: orcamento, fornecedores, validaAte, estado } = autorizacao;
  const valores = gastos?.estado === 'disponivel' ? gastos.dados : null;
  const livre = valores ? Math.max(0, orcamento - valores.gastoCentavos - valores.reservadoCentavos) : 0;
  const getLargura = (centavos: number) => ({ width: `${Math.min(100, (centavos / orcamento) * 100)}%` });

  return (
    <>
      {estado === 'expirada' && <Situacao texto="A validade acabou: o agente não pode comprar para esta máquina." />}
      <dl className="dados">
        <Dado nome="Limite por compra" valor={formatReais(limitePorCompraCentavos)} />
        <Dado nome="Orçamento total" valor={formatReais(orcamento)} />
        <Dado nome="Válido até" valor={formatData(validaAte)} />
      </dl>
      {valores ? (
        <>
          <div className="orcamento" aria-hidden="true">
            <span className="orcamento-gasto" style={getLargura(valores.gastoCentavos)} />
            <span className="orcamento-reservado" style={getLargura(valores.reservadoCentavos)} />
          </div>
          <dl className="dados">
            <Dado nome="Gasto" valor={formatReais(valores.gastoCentavos)} />
            <Dado nome="Reservado para compras em andamento" valor={formatReais(valores.reservadoCentavos)} />
            <Dado nome="Ainda disponível" valor={formatReais(livre)} />
          </dl>
        </>
      ) : (
        <p>Não conseguimos conferir o gasto agora.</p>
      )}
      <dl className="dados">
        <Dado nome="Fornecedores permitidos" valor={fornecedores.map(({ nome }) => nome).join(', ')} />
      </dl>
    </>
  );
}

const Dado = ({ nome, valor }: { nome: string; valor: string }) => (
  <div>
    <dt>{nome}</dt>
    <dd>{valor}</dd>
  </div>
);
