import { Dado } from '../dado.tsx';
import { formatInstante, formatReais } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { CompraChamado, Parte } from '../tipos.ts';
import { getSeloCompra, TIPOS } from './textos.ts';

const TRANSACAO_URL = 'https://sepolia.basescan.org/tx/';

export function ComprasChamado({ compras }: { compras: Parte<CompraChamado[]> }) {
  return (
    <section className="cartao cartao-largo" aria-labelledby="titulo-compras">
      <h2 id="titulo-compras">Compras</h2>
      {compras.estado !== 'disponivel' && (
        <p role="alert">Não conseguimos conferir as compras agora. Nenhuma compra é feita por causa deste erro.</p>
      )}
      {compras.estado === 'disponivel' && compras.dados.length === 0 && <p>O agente ainda não comprou nada neste chamado.</p>}
      {compras.estado === 'disponivel' && compras.dados.length > 0 && (
        <ul className="compras">
          {compras.dados.map((compra) => (
            <ItemCompra key={compra.tipo} compra={compra} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ItemCompra({ compra }: { compra: CompraChamado }) {
  const { tipo, descricao, fornecedorNome, valorCentavos, txHash, entrega } = compra;
  const { nome, texto, icone, selo } = getSeloCompra(compra);
  return (
    <li>
      <p className={`selo selo-${selo}`}>
        <Icone nome={icone} /> {nome}
      </p>
      <div className="aprovacao-topo">
        <h3>
          {TIPOS[tipo]}: {descricao}
        </h3>
        <p className="compra-valor">{formatReais(valorCentavos)}</p>
      </div>
      {texto && <p>{texto}</p>}
      <dl className="dados">
        <Dado nome="Fornecedor" valor={fornecedorNome} />
        {entrega?.previsaoEntregaEm && <Dado nome="Chega" valor={formatInstante(entrega.previsaoEntregaEm)} />}
        {entrega?.agendadoPara && <Dado nome="Visita" valor={formatInstante(entrega.agendadoPara)} />}
        {entrega && <Dado nome="Comprovante" valor={entrega.comprovanteId} />}
        {txHash && (
          <Dado
            nome="Base Sepolia"
            valor={
              <a
                href={`${TRANSACAO_URL}${txHash}`}
                target="_blank"
                rel="noreferrer"
                aria-label={`Ver transação na Base Sepolia: ${TIPOS[tipo]}. Abre em outra aba`}
              >
                Ver transação
              </a>
            }
          />
        )}
      </dl>
    </li>
  );
}
