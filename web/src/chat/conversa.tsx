import { useCallback, useId, useState, type FormEvent } from 'react';
import { INTERVALO_COM_CHAMADO_MS, INTERVALO_SEM_CHAMADO_MS } from '../configuracao.ts';
import { formatInstante } from '../formatar.ts';
import type { ClienteApi, MensagemChat } from '../tipos.ts';
import { useBusca } from '../use-busca.ts';

type Props = { api: ClienteApi; chamadoId: string; onSessaoEncerrada: () => void };
type Envio = Pick<MensagemChat, 'mensagemId' | 'texto'>;
type Conversa = { mensagens: MensagemChat[] };

const MAXIMO = 500;
const SEM_RESPOSTA = 'Não sabemos se a mensagem chegou. Envie de novo: ela não será repetida.';

const getIntervalo = (conversa: Conversa | null): number =>
  conversa?.mensagens.some(({ estado }) => estado === 'processando') ? INTERVALO_COM_CHAMADO_MS : INTERVALO_SEM_CHAMADO_MS;

export function Conversa({ api, chamadoId, onSessaoEncerrada }: Props) {
  const buscar = useCallback(() => api.listMensagens(chamadoId), [api, chamadoId]);
  const { dados, erro, recarregar } = useBusca(buscar, { onSessaoEncerrada, getIntervalo });
  const [texto, setTexto] = useState('');
  const [incerta, setIncerta] = useState<Envio | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState('');
  const campoId = useId();

  async function enviar(envio: Envio): Promise<boolean> {
    setAviso('');
    setEnviando(true);
    const resposta = await api.sendMensagem(chamadoId, envio);
    if ('erro' in resposta) {
      if (resposta.erro === 'sessao_encerrada') {
        onSessaoEncerrada();
        return false;
      }
      setIncerta(resposta.erro === 'indisponivel' ? envio : null);
      setAviso(resposta.erro === 'indisponivel' ? SEM_RESPOSTA : (resposta.mensagem ?? 'Não foi possível enviar a mensagem.'));
    } else {
      setIncerta(null);
      await recarregar();
    }
    setEnviando(false);
    return 'dados' in resposta;
  }

  async function enviarNova(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    const limpo = texto.trim();
    if (!limpo) return setAviso('Escreva uma mensagem.');
    const envio = incerta?.texto === limpo ? incerta : { mensagemId: `msg-${crypto.randomUUID()}`, texto: limpo };
    if (await enviar(envio)) setTexto('');
  }

  return (
    <section className="cartao cartao-livre cartao-inteiro" aria-labelledby="titulo-conversa">
      <h2 id="titulo-conversa">Converse com o agente</h2>
      <p>Uma compra pedida aqui segue os mesmos limites e aprovações.</p>
      {erro && (
        <p role="alert" className="aviso">
          {dados ? 'Sem conexão agora. A conversa pode estar desatualizada.' : 'Não conseguimos buscar a conversa agora.'}
        </p>
      )}
      <div role="log" aria-label="Mensagens">
        <ol className="mensagens">
          {dados?.mensagens.map((mensagem) => (
            <ItemMensagem
              key={mensagem.mensagemId}
              mensagem={mensagem}
              enviando={enviando}
              onReenviar={() => !enviando && void enviar({ mensagemId: mensagem.mensagemId, texto: mensagem.texto })}
            />
          ))}
        </ol>
      </div>
      <form onSubmit={(evento) => void enviarNova(evento)}>
        <div className="campo">
          <label htmlFor={campoId}>Mensagem</label>
          <textarea
            id={campoId}
            value={texto}
            maxLength={MAXIMO}
            aria-describedby={`${campoId}-tamanho`}
            onChange={({ target }) => setTexto(target.value)}
          />
          <p id={`${campoId}-tamanho`} className="mensagem-tamanho">
            {texto.length} de {MAXIMO} caracteres
          </p>
        </div>
        {aviso && (
          <p role="alert" className="aviso">
            {aviso}
          </p>
        )}
        <div className="acoes">
          <button type="submit" className="botao botao-forte" aria-disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar'}
          </button>
        </div>
      </form>
    </section>
  );
}

type PropsItem = { mensagem: MensagemChat; enviando: boolean; onReenviar: () => void };

function ItemMensagem({ mensagem: { autorNome, texto, criadaEm, estado, resposta }, enviando, onReenviar }: PropsItem) {
  return (
    <li>
      <div className="mensagem">
        <p className="mensagem-autor">
          <strong>{autorNome}</strong> <time dateTime={criadaEm}>{formatInstante(criadaEm)}</time>
        </p>
        <p className="mensagem-texto">{texto}</p>
      </div>
      <div className="mensagem mensagem-agente">
        <p className="mensagem-autor">
          <strong>Agente</strong>
        </p>
        {estado === 'respondida' && <p className="mensagem-texto">{resposta}</p>}
        {estado === 'processando' && <p>Respondendo…</p>}
        {estado === 'falhou' && (
          <>
            <p>Não consegui responder.</p>
            <button
              type="button"
              className="botao botao-leve"
              aria-label={`Reenviar: ${texto}`}
              aria-disabled={enviando}
              onClick={onReenviar}
            >
              Reenviar
            </button>
          </>
        )}
      </div>
    </li>
  );
}
