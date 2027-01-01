export type Configuracao = { apiUrl: string; userPoolId: string; clientId: string };

export const INTERVALO_COM_CHAMADO_MS = 3_000;
export const INTERVALO_SEM_CHAMADO_MS = 10_000;
export const INTERVALO_APROVACOES_MS = 10_000;
export const PRAZO_API_MS = 8_000;
export const PRAZO_ACAO_MS = 28_000;
export const VIBRACAO_MAXIMA_DO_GRAFICO = 10;

export function readConfiguracao(ambiente: Record<string, unknown>): Configuracao | null {
  const { VITE_API_URL: apiUrl, VITE_COGNITO_USER_POOL_ID: userPoolId, VITE_COGNITO_CLIENT_ID: clientId } = ambiente;
  if (!isTexto(apiUrl) || !isTexto(userPoolId) || !isTexto(clientId)) return null;
  return { apiUrl: apiUrl.replace(/\/$/, ''), userPoolId, clientId };
}

const isTexto = (valor: unknown): valor is string => typeof valor === 'string' && valor !== '';
