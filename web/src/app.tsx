import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { TelaLogin } from './acesso/tela-login.tsx';
import { TelaAprovacoes } from './aprovacoes/tela-aprovacoes.tsx';
import { TelaChamado } from './chamados/tela-chamado.tsx';
import { TelaChamados } from './chamados/tela-chamados.tsx';
import { BarraDemonstracao } from './demonstracao/barra-demonstracao.tsx';
import { TelaEquipe } from './equipe/tela-equipe.tsx';
import { TelaLimites } from './limites/tela-limites.tsx';
import { Menu } from './menu.tsx';
import { TelaPainel } from './painel/tela-painel.tsx';
import { TelaAviso } from './tela-aviso.tsx';
import { TelaEmConstrucao } from './tela-em-construcao.tsx';
import type { Acesso, ClienteApi, Conta } from './tipos.ts';

type Sessao =
  { etapa: 'conferindo' | 'sem_acesso' | 'indisponivel' } | { etapa: 'fora'; aviso?: string } | { etapa: 'dentro'; conta: Conta };

export function App({ acesso, api }: { acesso: Acesso; api: ClienteApi }) {
  const [sessao, setSessao] = useState<Sessao>({ etapa: 'conferindo' });
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    async function conferir() {
      const proxima = await checkSessao(acesso, api);
      if (ativo) setSessao(proxima);
    }
    void conferir();
    return () => {
      ativo = false;
    };
  }, [acesso, api, tentativa]);

  const conferirDeNovo = () => {
    setSessao({ etapa: 'conferindo' });
    setTentativa((anterior) => anterior + 1);
  };
  const sair = async (aviso?: string) => {
    setSessao(aviso ? { etapa: 'fora', aviso } : { etapa: 'fora' });
    await acesso.endSessao().catch(() => undefined);
  };
  const voltarAoPainel = () => {
    history.replaceState(null, '', '/');
    conferirDeNovo();
  };
  const avisarSessaoEncerrada = () => void sair('Sua sessão terminou. Entre de novo para continuar.');

  return (
    <div className="sismo">
      <p className="faixa">Demonstração: dados fictícios e USDC de teste</p>
      {renderTela()}
    </div>
  );

  function renderTela() {
    if (sessao.etapa === 'fora') return <TelaLogin acesso={acesso} aviso={sessao.aviso} onEntrar={conferirDeNovo} />;
    if (sessao.etapa !== 'dentro') return <TelaAviso etapa={sessao.etapa} onTentar={conferirDeNovo} onSair={() => void sair()} />;
    const { papel, email } = sessao.conta;
    const menu = <Menu papel={papel} onSair={() => void sair()} />;
    const tela = { api, papel, menu, onSessaoEncerrada: avisarSessaoEncerrada };
    return (
      <BrowserRouter>
        {papel === 'desenvolvedor' && <BarraDemonstracao api={api} onSessaoEncerrada={avisarSessaoEncerrada} />}
        <Routes>
          <Route index element={<TelaPainel api={api} menu={menu} onSessaoEncerrada={avisarSessaoEncerrada} />} />
          <Route path="/chamados" element={<TelaChamados {...tela} />} />
          <Route path="/chamados/:chamadoId" element={<TelaChamado {...tela} />} />
          <Route path="/aprovacoes" element={<TelaAprovacoes {...tela} />} />
          <Route path="/limites" element={<TelaLimites {...tela} />} />
          {papel === 'administrador' && (
            <Route path="/equipe" element={<TelaEquipe {...tela} emailAtual={email} onPerderAcesso={voltarAoPainel} />} />
          )}
          <Route
            path="*"
            element={<TelaEmConstrucao titulo="Página não encontrada" texto="Confira o endereço ou use o menu." menu={menu} />}
          />
        </Routes>
      </BrowserRouter>
    );
  }
}

async function checkSessao(acesso: Acesso, api: ClienteApi): Promise<Sessao> {
  if (!(await acesso.hasSessao())) return { etapa: 'fora' };
  const resposta = await api.getConta();
  if ('dados' in resposta) return { etapa: 'dentro', conta: resposta.dados };
  if (resposta.erro === 'sessao_encerrada') return { etapa: 'fora', aviso: 'Sua sessão terminou. Entre de novo para continuar.' };
  return { etapa: resposta.erro === 'sem_acesso' ? 'sem_acesso' : 'indisponivel' };
}
