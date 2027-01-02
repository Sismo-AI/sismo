import type { AcaoSensor, CenarioDemonstracao } from '../tipos.ts';
import { isObjeto, isTexto } from '../validar.ts';

const CENARIOS: CenarioDemonstracao[] = ['reparo_concluido', 'compra_bloqueada', 'confirmacao_perdida'];
const ACOES: AcaoSensor[] = ['simular_falha', 'normalizar'];
const ALERTAS = ['alerta_enviado', 'alerta_ja_enviado'] as const;
const NORMALIZACOES = ['normalizada', 'ja_normal'] as const;

export type ResultadoComando =
  | { resultado: (typeof ALERTAS)[number]; chamadoId: string }
  | { resultado: (typeof NORMALIZACOES)[number] }
  | { erro: 'envio_falhou' | 'estado_mudou' | 'comando_recusado' };

export function toCenario(valor: unknown): CenarioDemonstracao | null {
  if (!isObjeto(valor) || Object.keys(valor).length !== 1) return null;
  return CENARIOS.find((cenario) => cenario === valor.cenario) ?? null;
}

export function toAcao(valor: unknown): AcaoSensor | null {
  if (!isObjeto(valor) || Object.keys(valor).length !== 1) return null;
  return ACOES.find((acao) => acao === valor.acao) ?? null;
}

export function toResultadoComando(resposta: unknown, acao: AcaoSensor): ResultadoComando | null {
  if (!isObjeto(resposta)) return null;
  if (resposta.erro === 'estado_mudou') return { erro: 'estado_mudou' };
  if (resposta.erro === 'maquina_desconhecida' || resposta.erro === 'pedido_invalido') return { erro: 'comando_recusado' };
  if (acao === 'normalizar') {
    const resultado = NORMALIZACOES.find((item) => item === resposta.resultado);
    return resultado ? { resultado } : null;
  }
  if (resposta.erro === 'envio_falhou') return { erro: 'envio_falhou' };
  const resultado = ALERTAS.find((item) => item === resposta.resultado);
  return resultado && isTexto(resposta.chamadoId) ? { resultado, chamadoId: resposta.chamadoId } : null;
}
