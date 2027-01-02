import { useCallback, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Cabecalho } from '../cabecalho.tsx';
import { INTERVALO_COM_CHAMADO_MS, INTERVALO_SEM_CHAMADO_MS } from '../configuracao.ts';
import { Conversa } from '../chat/conversa.tsx';
import { formatHora, formatInstante } from '../formatar.ts';
import type { Chamado, ClienteApi, SituacaoChamado } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';
import { ComprasChamado } from './compras-chamado.tsx';
import { DecisaoChamado } from './decisao-chamado.tsx';
import { LinhaDoTempo } from './linha-do-tempo.tsx';
import { getTextoSituacao } from './textos.ts';

type Props = { api: ClienteApi; menu: ReactNode; onSessaoEncerrada: () => void };

const getIntervalo = (chamado: Chamado | null): number => (chamado?.resolvidoEm ? INTERVALO_SEM_CHAMADO_MS : INTERVALO_COM_CHAMADO_MS);

const getSituacao = ({ situacao }: Chamado) => (situacao.estado === 'disponivel' ? situacao.dados : null);

const SITUACOES_COM_APROVACAO: (SituacaoChamado | null)[] = ['esperando_aprovacao', 'falta_concluir', 'aprovacao_vencida'];

const needsAprovacao = (chamado: Chamado): boolean =>
  SITUACOES_COM_APROVACAO.includes(getSituacao(chamado)) ||
  (getSituacao(chamado) === 'precisa_de_uma_pessoa' &&
    chamado.compras.estado === 'disponivel' &&
    chamado.compras.dados.some(({ aprovacao }) => aprovacao === 'recusada'));

export function TelaChamado({ api, menu, onSessaoEncerrada }: Props) {
  const { chamadoId = '' } = useParams();
  const buscar = useCallback(() => api.getChamado(chamadoId), [api, chamadoId]);
  const { dados: chamado, erro, atualizadoEm, recarregar } = useBusca(buscar, { onSessaoEncerrada, getIntervalo });

  if (!chamado) {
    const texto = erro === 'nao_encontrado' ? 'Este chamado não existe na sua empresa.' : 'Não conseguimos buscar este chamado agora.';
    return (
      <main className="pagina">
        <Cabecalho titulo="Chamado" texto={erro ? texto : 'Buscando o chamado.'} menu={menu} isErro={erro !== null}>
          {erro === 'nao_encontrado' && (
            <Link className="botao" to="/chamados">
              Ver todos os chamados
            </Link>
          )}
          {erro && erro !== 'nao_encontrado' && (
            <button type="button" className="botao" onClick={() => void recarregar()}>
              Tentar de novo
            </button>
          )}
        </Cabecalho>
      </main>
    );
  }

  const situacao = getSituacao(chamado);
  const { nome, texto, icone, cena } = getTextoSituacao(situacao);
  const hasDecisao = needsAprovacao(chamado);
  return (
    <main className="pagina">
      <Cabecalho titulo={chamado.maquinaNome} texto={texto} menu={menu} cena={cena} situacao={{ nome, icone }}>
        <div className="chamado-lado">
          <p className="chamado-data">
            Aberto {formatInstante(chamado.abertoEm)}
            {chamado.resolvidoEm && `, resolvido ${formatInstante(chamado.resolvidoEm)}`}
          </p>
          {hasDecisao && (
            <Link className="botao" to="/aprovacoes">
              Ver aprovações
            </Link>
          )}
          {erro && atualizadoEm && (
            <p role="alert" className="desatualizado">
              Sem conexão agora. Estes dados são das {formatHora(atualizadoEm)}.
            </p>
          )}
        </div>
      </Cabecalho>
      <div className="cartoes">
        <ComprasChamado compras={chamado.compras} />
        <DecisaoChamado etapas={chamado.etapas} compras={chamado.compras} />
        <Conversa api={api} chamadoId={chamadoId} onSessaoEncerrada={onSessaoEncerrada} />
        <LinhaDoTempo etapas={chamado.etapas} />
      </div>
    </main>
  );
}
