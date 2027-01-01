import { PRAZO_API_MS } from '../configuracao.ts';
import type { ClienteApi, Conta, ErroApi, Painel, Resposta } from '../tipos.ts';

type Dependencias = { apiUrl: string; getToken: () => Promise<string | null>; fetch?: typeof fetch };

const ERROS: Record<number, ErroApi> = { 401: 'sessao_encerrada', 403: 'sem_acesso', 404: 'nao_encontrado' };

export function createClienteApi({ apiUrl, getToken, fetch: buscar = fetch }: Dependencias): ClienteApi {
  async function get<T>(rota: string): Promise<Resposta<T>> {
    try {
      const token = await getToken();
      if (!token) return { erro: 'sessao_encerrada' };
      const resposta = await buscar(`${apiUrl}${rota}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(PRAZO_API_MS),
      });
      return resposta.ok ? { dados: (await resposta.json()) as T } : { erro: ERROS[resposta.status] ?? 'indisponivel' };
    } catch {
      return { erro: 'indisponivel' };
    }
  }

  return { getConta: () => get<Conta>('/conta'), getPainel: () => get<Painel>('/painel') };
}
