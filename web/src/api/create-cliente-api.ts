import { PRAZO_API_MS } from '../configuracao.ts';
import type { ClienteApi, ErroApi, Resposta } from '../tipos.ts';
import { isConta, isPainel } from './validar-resposta.ts';
import { withPrazo } from './with-prazo.ts';

type Dependencias = { apiUrl: string; getToken: () => Promise<string | null>; fetch?: typeof fetch };

const ERROS: Record<number, ErroApi> = { 401: 'sessao_encerrada', 403: 'sem_acesso', 404: 'nao_encontrado' };

export function createClienteApi({ apiUrl, getToken, fetch: buscar = fetch }: Dependencias): ClienteApi {
  async function request<T>(rota: string, isEsperado: (dado: unknown) => dado is T): Promise<Resposta<T>> {
    const token = await getToken();
    if (!token) return { erro: 'sessao_encerrada' };
    const resposta = await buscar(`${apiUrl}${rota}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(PRAZO_API_MS),
    });
    if (!resposta.ok) return { erro: ERROS[resposta.status] ?? 'indisponivel' };
    const dados: unknown = await resposta.json();
    return isEsperado(dados) ? { dados } : { erro: 'indisponivel' };
  }

  async function get<T>(rota: string, isEsperado: (dado: unknown) => dado is T): Promise<Resposta<T>> {
    try {
      return await withPrazo(request(rota, isEsperado), PRAZO_API_MS);
    } catch {
      return { erro: 'indisponivel' };
    }
  }

  return { getConta: () => get('/conta', isConta), getPainel: () => get('/painel', isPainel) };
}
