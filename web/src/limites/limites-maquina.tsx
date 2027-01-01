import { useCallback, useState } from 'react';
import type { ClienteApi, MaquinaPainel, Papel } from '../tipos.ts';
import { focar } from '../focar.ts';
import { useBusca } from '../use-busca.ts';
import { FormularioLimites } from './formulario-limites.tsx';
import { ResumoLimites } from './resumo-limites.tsx';

type Props = { api: ClienteApi; papel: Papel; maquina: MaquinaPainel; onSessaoEncerrada: () => void };

export function LimitesMaquina({ api, papel, maquina: { maquinaId, nome }, onSessaoEncerrada }: Props) {
  const buscar = useCallback(() => api.getLimites(maquinaId), [api, maquinaId]);
  const { dados: limites, erro, recarregar } = useBusca(buscar, { onSessaoEncerrada });
  const [salvo, setSalvo] = useState(false);

  if (!limites && !erro) return <div className="cartao cartao-largo pulsa" aria-hidden="true" />;
  if (!limites) {
    return (
      <section className="cartao cartao-largo" aria-labelledby="titulo-limites">
        <h2 id="titulo-limites">{nome}</h2>
        <p role="alert">
          {erro === 'nao_encontrado' ? 'Esta máquina não foi encontrada na sua empresa.' : 'Não conseguimos buscar os limites agora.'}
        </p>
        <div>
          <button type="button" className="botao botao-forte" onClick={recarregar}>
            Tentar de novo
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="cartao cartao-largo" aria-labelledby="titulo-limites">
        <h2 id="titulo-limites">{nome}</h2>
        <div role="status">
          {salvo && (
            <p className="aviso" tabIndex={-1} ref={focar}>
              Limites salvos. O gasto desta máquina recomeçou do zero.
            </p>
          )}
        </div>
        {erro && (
          <p role="alert" className="erro-formulario">
            Não conseguimos atualizar os valores. Abra a tela de novo para conferir.
          </p>
        )}
        <ResumoLimites limites={limites} />
        {papel !== 'administrador' && <p>Só um administrador da sua empresa muda estes limites.</p>}
      </section>
      {papel === 'administrador' && (
        <section className="cartao" aria-labelledby="titulo-mudar">
          <FormularioLimites
            key={limites.autorizacao?.autorizacaoId ?? 'nova'}
            api={api}
            maquinaId={maquinaId}
            nome={nome}
            autorizacao={limites.autorizacao}
            onSessaoEncerrada={onSessaoEncerrada}
            onEnviar={() => setSalvo(false)}
            onSalvar={() => {
              setSalvo(true);
              return recarregar();
            }}
          />
        </section>
      )}
    </>
  );
}
