import { createFacilitadorHttp } from './facilitador-http.ts';
import { createFacilitadorMemoria } from './facilitador-memoria.ts';
import type { FacilitadorX402, ModoFacilitadorX402 } from './tipos-x402.ts';

export interface ConfigFacilitadorX402 {
  readonly modo: ModoFacilitadorX402;
  readonly urlPrimario?: string;
  readonly urlSecundario?: string;
  readonly timeoutMs?: number;
  readonly fetchFn?: typeof fetch;
}

export function createFacilitador(config: ConfigFacilitadorX402): FacilitadorX402 {
  if (config.modo === 'memoria') {
    return createFacilitadorMemoria();
  }
  const urls = [config.urlPrimario, config.urlSecundario]
    .filter((url): url is string => typeof url === 'string')
    .map((url) => url.trim())
    .filter((url) => url.length > 0);
  return createFacilitadorHttp({
    urlsFacilitadores: urls,
    timeoutMs: config.timeoutMs,
    fetchFn: config.fetchFn,
  });
}
