import type { EtapaChamado, EventoChamado } from '../tipos.ts';
import { isCentavos, isInstante, isObjeto, isTexto } from '../validar.ts';

export const ETAPAS: EtapaChamado[] = [
  'alerta',
  'manual',
  'decisao',
  'verificacao',
  'aprovacao',
  'reserva',
  'pagamento',
  'confirmacao',
  'entrega',
  'normalizacao',
  'precisa_de_uma_pessoa',
];

const isInteiro = (valor: unknown): valor is number => Number.isInteger(valor) && Number(valor) >= 0;

function toTrecho(valor: unknown): EventoChamado['trechoManual'] {
  if (!isObjeto(valor) || !isTexto(valor.documento) || !isInteiro(valor.pagina) || !isTexto(valor.texto)) return undefined;
  return { documento: valor.documento, pagina: valor.pagina, texto: valor.texto };
}

function toConta(valor: unknown): EventoChamado['contaDecisao'] {
  if (!isObjeto(valor)) return undefined;
  const { custoParadaCentavos, custoReparoCentavos, prazoHoras } = valor;
  if (!isInteiro(custoParadaCentavos) || !isCentavos(custoReparoCentavos) || !isInteiro(prazoHoras)) return undefined;
  return { custoParadaCentavos, custoReparoCentavos, prazoHoras };
}

export function toEvento(resposta: unknown): EventoChamado | null {
  if (!isObjeto(resposta)) return null;
  const { eventoId, chamadoId, empresaId, maquinaId, instante, descricao, valorCentavos } = resposta;
  const etapa = ETAPAS.find((item) => item === resposta.etapa);
  const textos = [eventoId, chamadoId, empresaId, maquinaId, descricao];
  if (!etapa || !textos.every(isTexto) || !isInstante(instante)) return null;
  if (!String(eventoId).startsWith(`${String(chamadoId)}:`)) return null;
  const evento = { eventoId, chamadoId, empresaId, maquinaId, instante, etapa, descricao } as EventoChamado;
  const trechoManual = toTrecho(resposta.trechoManual);
  const contaDecisao = toConta(resposta.contaDecisao);
  if (isTexto(resposta.estado)) evento.estado = resposta.estado;
  if (isTexto(resposta.fornecedorId)) evento.fornecedorId = resposta.fornecedorId;
  if (isCentavos(valorCentavos)) evento.valorCentavos = valorCentavos;
  if (trechoManual) evento.trechoManual = trechoManual;
  if (contaDecisao) evento.contaDecisao = contaDecisao;
  return evento;
}

export const sortEventos = (eventos: EventoChamado[]): EventoChamado[] =>
  eventos.toSorted((a, b) => Date.parse(a.instante) - Date.parse(b.instante) || ETAPAS.indexOf(a.etapa) - ETAPAS.indexOf(b.etapa));
