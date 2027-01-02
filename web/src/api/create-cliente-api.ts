import { PRAZO_ACAO_MS, PRAZO_API_MS } from '../configuracao.ts';
import type { ClienteApi, ErroApi, Resposta } from '../tipos.ts';
import {
  isAutorizacaoCriada,
  isAvisoAgente,
  isChamado,
  isCenario,
  isConta,
  isContaCriada,
  isContaMudada,
  isDemonstracao,
  isLimites,
  isEquipe,
  isListaAprovacoes,
  isListaChamados,
  isListaFornecedores,
  isListaMensagens,
  isMensagemEnviada,
  isPainel,
  isResultadoComando,
  isResultadoDecisao,
  readMensagem,
} from './validar-resposta.ts';
import { withPrazo } from './with-prazo.ts';

type Validador<T> = (dado: unknown) => dado is T;
type Envio = { metodo?: 'POST' | 'PATCH'; corpo?: unknown; prazoMs: number };
type Dependencias = { apiUrl: string; getToken: () => Promise<string | null>; fetch?: typeof fetch };

const ERROS: Record<number, ErroApi> = {
  400: 'recusado',
  401: 'sessao_encerrada',
  403: 'sem_acesso',
  404: 'nao_encontrado',
  409: 'recusado',
};

export function createClienteApi({ apiUrl, getToken, fetch: buscar = fetch }: Dependencias): ClienteApi {
  async function request<T>(rota: string, isEsperado: Validador<T>, { metodo = 'POST', corpo, prazoMs }: Envio): Promise<Resposta<T>> {
    const token = await getToken();
    if (!token) return { erro: 'sessao_encerrada' };
    const resposta = await buscar(`${apiUrl}${rota}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(prazoMs),
      ...(corpo === undefined ? {} : { method: metodo, body: JSON.stringify(corpo) }),
    });
    const erro = resposta.ok ? null : (ERROS[resposta.status] ?? 'indisponivel');
    if (erro === 'recusado') return { erro, ...readMensagem(await resposta.json()) };
    if (erro) return { erro };
    const dados: unknown = await resposta.json();
    return isEsperado(dados) ? { dados } : { erro: 'indisponivel' };
  }

  async function send<T>(rota: string, isEsperado: Validador<T>, envio: Envio): Promise<Resposta<T>> {
    try {
      return await withPrazo(request(rota, isEsperado, envio), envio.prazoMs);
    } catch {
      return { erro: 'indisponivel' };
    }
  }

  const get = <T>(rota: string, isEsperado: Validador<T>) => send(rota, isEsperado, { prazoMs: PRAZO_API_MS });
  const post = <T>(rota: string, isEsperado: Validador<T>, corpo: unknown = {}) =>
    send(rota, isEsperado, { corpo, prazoMs: PRAZO_ACAO_MS });
  const getRota = (aprovacaoId: string, acao: string) => `/aprovacoes/${encodeURIComponent(aprovacaoId)}/${acao}`;
  const getRotaMensagens = (chamadoId: string) => `/chamados/${encodeURIComponent(chamadoId)}/mensagens`;

  return {
    getConta: () => get('/conta', isConta),
    listEquipe: () => get('/equipe', isEquipe),
    createConta: (pedido) => post('/equipe', isContaCriada, pedido),
    changePapel: (usuarioId, papel) =>
      send(`/equipe/${encodeURIComponent(usuarioId)}`, isContaMudada, { metodo: 'PATCH', corpo: { papel }, prazoMs: PRAZO_ACAO_MS }),
    getPainel: () => get('/painel', isPainel),
    listChamados: () => get('/chamados', isListaChamados),
    getChamado: (chamadoId) => get(`/chamados/${encodeURIComponent(chamadoId)}`, isChamado),
    listMensagens: (chamadoId) => get(getRotaMensagens(chamadoId), isListaMensagens),
    sendMensagem: (chamadoId, envio) => post(getRotaMensagens(chamadoId), isMensagemEnviada, envio),
    getDemonstracao: () => get('/demonstracao', isDemonstracao),
    changeCenario: (cenario) => post('/demonstracao/cenario', isCenario, { cenario }),
    runComando: (acao) => post('/demonstracao/maquina', isResultadoComando, { acao }),
    getLimites: (maquinaId) => get(`/autorizacao?maquinaId=${encodeURIComponent(maquinaId)}`, isLimites),
    listFornecedores: () => get('/fornecedores', isListaFornecedores),
    saveLimites: (pedido) => post('/autorizacao', isAutorizacaoCriada, pedido),
    listAprovacoes: () => get('/aprovacoes', isListaAprovacoes),
    decideAprovacao: (aprovacaoId, decisao) => post(getRota(aprovacaoId, 'decisao'), isResultadoDecisao, decisao),
    requestAgain: (aprovacaoId) => post(getRota(aprovacaoId, 'pedir-de-novo'), isAvisoAgente),
    reopenAprovacao: (aprovacaoId) => post(getRota(aprovacaoId, 'reabrir'), isAvisoAgente),
  };
}
