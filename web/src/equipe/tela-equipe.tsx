import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { Cabecalho } from '../cabecalho.tsx';
import { focar } from '../focar.ts';
import type { ClienteApi, ContaDaEquipe } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';
import { FormularioConta } from './formulario-conta.tsx';
import { ItemConta } from './item-conta.tsx';

type Props = { api: ClienteApi; emailAtual: string; menu: ReactNode; onSessaoEncerrada: () => void; onPerderAcesso: () => void };

const countAdministradores = (contas: ContaDaEquipe[]): number => contas.filter(({ papel }) => papel === 'administrador').length;

function getTexto(contas: ContaDaEquipe[] | undefined, isErro: boolean): string {
  if (!contas) return isErro ? 'Não conseguimos buscar as contas agora. Nada foi mudado.' : 'Buscando as contas.';
  return 'Todos veem as máquinas e usam o chat. Só administradores mudam limites, aprovam compras e cuidam das contas.';
}

export function TelaEquipe({ api, emailAtual, menu, onSessaoEncerrada, onPerderAcesso }: Props) {
  const { dados, erro, recarregar } = useBusca(api.listEquipe, { onSessaoEncerrada });
  const [aviso, setAviso] = useState('');
  const perderAcesso = useEffectEvent(onPerderAcesso);
  useEffect(() => {
    if (erro === 'sem_acesso') perderAcesso();
  }, [erro]);
  const contas = dados?.contas;
  const avisar = (texto: string) => {
    setAviso(texto);
    return recarregar();
  };
  const limparAviso = () => setAviso('');

  return (
    <main className="pagina">
      <Cabecalho titulo="Equipe" texto={getTexto(contas, erro !== null)} menu={menu} isErro={!contas && erro !== null}>
        {!contas && erro && (
          <button type="button" className="botao" onClick={recarregar}>
            Tentar de novo
          </button>
        )}
      </Cabecalho>
      {contas && (
        <div className="cartoes">
          <section className="cartao cartao-largo" aria-labelledby="titulo-contas">
            <h2 id="titulo-contas">Contas da empresa</h2>
            <div role="status">
              {aviso && (
                <p key={aviso} className="aviso" tabIndex={-1} ref={focar}>
                  {aviso}
                </p>
              )}
            </div>
            {erro && (
              <p role="alert" className="erro-formulario">
                Não conseguimos atualizar a lista. Abra a tela de novo para conferir.
              </p>
            )}
            <ul className="equipe">
              {contas.map((conta) => (
                <li key={conta.usuarioId}>
                  <ItemConta
                    api={api}
                    conta={conta}
                    isAtual={conta.email === emailAtual}
                    isUnicoAdministrador={conta.papel === 'administrador' && countAdministradores(contas) === 1}
                    onEnviar={limparAviso}
                    onMudar={avisar}
                    onConferir={recarregar}
                    onSessaoEncerrada={onSessaoEncerrada}
                    onPerderAcesso={onPerderAcesso}
                  />
                </li>
              ))}
            </ul>
          </section>
          <section className="cartao" aria-labelledby="titulo-conta-nova">
            <FormularioConta
              api={api}
              onEnviar={limparAviso}
              onCriar={avisar}
              onConferir={recarregar}
              onSessaoEncerrada={onSessaoEncerrada}
              onPerderAcesso={onPerderAcesso}
            />
          </section>
        </div>
      )}
    </main>
  );
}
