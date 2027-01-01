import { formatInstante, formatReais } from '../formatar.ts';
import type { EtapaChamado } from '../tipos.ts';
import { getNomeEtapa } from './textos.ts';

export const LinhaDoTempo = ({ etapas }: { etapas: EtapaChamado[] }) => (
  <section className="cartao cartao-livre cartao-inteiro" aria-labelledby="titulo-etapas">
    <h2 id="titulo-etapas">O que aconteceu</h2>
    <ol className="etapas">
      {etapas.map((etapa) => (
        <ItemEtapa key={etapa.eventoId} etapa={etapa} />
      ))}
    </ol>
  </section>
);

function ItemEtapa({ etapa }: { etapa: EtapaChamado }) {
  const { instante, descricao, fornecedorNome, valorCentavos, trechoManual } = etapa;
  const detalhe = [fornecedorNome, valorCentavos && formatReais(valorCentavos)].filter(Boolean).join(', ');
  return (
    <li>
      <time dateTime={instante}>{formatInstante(instante)}</time>
      <div>
        <h3>{getNomeEtapa(etapa)}</h3>
        <p>{descricao}</p>
        {detalhe && <p>{detalhe}</p>}
        {trechoManual && (
          <figure>
            <blockquote>{trechoManual.texto}</blockquote>
            <figcaption>
              {trechoManual.documento}, página {trechoManual.pagina}
            </figcaption>
          </figure>
        )}
      </div>
    </li>
  );
}
