import type { ReactNode } from 'react';
import { Cabecalho } from '../cabecalho.tsx';
import { INTERVALO_APROVACOES_MS } from '../configuracao.ts';
import { formatHora } from '../formatar.ts';
import { Icone } from '../icone.tsx';
import type { Aprovacao, ClienteApi, ErroApi, ListaAprovacoes, Papel } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';
import { ItemAprovacao } from './item-aprovacao.tsx';

type Props = { api: ClienteApi; papel: Papel; menu: ReactNode; onSessaoEncerrada: () => void };

const getIntervalo = () => INTERVALO_APROVACOES_MS;

const sortPorDecisao = (aprovacoes: Aprovacao[]): Aprovacao[] =>
  aprovacoes.toSorted(
    (a, b) => Number(b.acao === 'decidir') - Number(a.acao === 'decidir') || Date.parse(b.criadaEm) - Date.parse(a.criadaEm),
  );

function getTexto(lista: ListaAprovacoes | null, erro: ErroApi | null): string {
  if (!lista)
    return erro ? 'Não conseguimos buscar as aprovações agora. Nenhuma compra foi feita por causa deste erro.' : 'Buscando as compras.';
  const esperando = lista.aprovacoes.filter(({ acao }) => acao === 'decidir').length;
  if (esperando === 0) return 'Nenhuma compra esperando decisão.';
  return esperando === 1 ? '1 compra esperando decisão.' : `${esperando} compras esperando decisão.`;
}

export function TelaAprovacoes({ api, papel, menu, onSessaoEncerrada }: Props) {
  const { dados: lista, erro, atualizadoEm, recarregar } = useBusca(api.listAprovacoes, { onSessaoEncerrada, getIntervalo });
  return (
    <main className="pagina">
      <Cabecalho titulo="Aprovações" texto={getTexto(lista, erro)} menu={menu} isErro={!lista && erro !== null}>
        {lista && erro && atualizadoEm && (
          <p role="alert" className="desatualizado">
            Sem conexão agora. Estes dados são das {formatHora(atualizadoEm)}.
          </p>
        )}
      </Cabecalho>
      <div className="cartoes">
        {lista && lista.aprovacoes.length > 0 && (
          <ul className="aprovacoes">
            {sortPorDecisao(lista.aprovacoes).map((aprovacao) => (
              <li key={aprovacao.aprovacaoId}>
                <ItemAprovacao
                  api={api}
                  aprovacao={aprovacao}
                  agora={lista.agora}
                  isAdministrador={papel === 'administrador'}
                  onMudar={recarregar}
                  onSessaoEncerrada={onSessaoEncerrada}
                />
              </li>
            ))}
          </ul>
        )}
        {lista?.aprovacoes.length === 0 && (
          <section className="cartao cartao-livre">
            <div className="sem-dados">
              <Icone nome="vazio" />
              <strong>Nada por aqui</strong>
              <p>Quando uma compra passar do limite, ela aparece nesta tela.</p>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
