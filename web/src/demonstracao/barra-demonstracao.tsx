import { useState } from 'react';
import type { CenarioDemonstracao, ClienteApi, Resposta } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';
import { ACOES, CENARIOS, getTextoCenario, getTextoResultado } from './textos.ts';

type Props = { api: ClienteApi; onSessaoEncerrada: () => void };

const SEM_RESPOSTA = 'Não tivemos resposta. Pode repetir: a mesma ação não abre outro chamado.';
const CENARIO_INCERTO = 'Não sabemos se o cenário mudou. Escolha de novo.';

export function BarraDemonstracao({ api, onSessaoEncerrada }: Props) {
  const { dados, erro, recarregar } = useBusca(api.getDemonstracao, { onSessaoEncerrada });
  const [escolhido, setEscolhido] = useState<CenarioDemonstracao | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');

  async function enviar<T>(pedido: Promise<Resposta<T>>, onCerto: (dados: T) => string, semResposta = SEM_RESPOSTA) {
    setAviso('');
    setEnviando(true);
    const resposta = await pedido;
    if ('dados' in resposta) setAviso(onCerto(resposta.dados));
    else if (resposta.erro === 'sessao_encerrada') {
      onSessaoEncerrada();
      return resposta;
    } else if (resposta.erro === 'sem_acesso' || resposta.erro === 'nao_encontrado') setAviso('A demonstração não está liberada.');
    else setAviso(resposta.mensagem ?? semResposta);
    setEnviando(false);
    return resposta;
  }

  async function conferir() {
    setEnviando(true);
    await recarregar();
    setEnviando(false);
  }

  if (!dados && erro !== 'indisponivel') return null;
  if (!dados) {
    return (
      <section className="demonstracao" aria-label="Demonstração">
        <p role="alert">{enviando ? 'Conferindo…' : 'Não conseguimos conferir a demonstração.'}</p>
        <button type="button" aria-disabled={enviando} onClick={() => !enviando && void conferir()}>
          Conferir de novo
        </button>
      </section>
    );
  }

  async function mudarCenario(cenario: CenarioDemonstracao) {
    setEscolhido(null);
    const resposta = await enviar(api.changeCenario(cenario), () => getTextoCenario(cenario), CENARIO_INCERTO);
    if ('dados' in resposta) setEscolhido(cenario);
  }

  return (
    <section className="demonstracao" aria-label="Demonstração">
      <div role="group" aria-label="Cenário">
        {CENARIOS.map(({ cenario, nome }) => (
          <button
            key={cenario}
            type="button"
            aria-pressed={cenario === escolhido}
            aria-disabled={enviando}
            onClick={() => !enviando && void mudarCenario(cenario)}
          >
            {nome}
          </button>
        ))}
      </div>
      <div role="group" aria-label={dados.maquinaNome}>
        {ACOES.map(({ acao, nome }) => (
          <button
            key={acao}
            type="button"
            aria-disabled={enviando}
            onClick={() => !enviando && void enviar(api.runComando(acao), getTextoResultado)}
          >
            {nome}
          </button>
        ))}
      </div>
      <p>Antes de cada cenário, um administrador precisa criar limites novos.</p>
      <p role="status">{enviando ? 'Enviando…' : aviso}</p>
    </section>
  );
}
