const FUSO = 'America/Sao_Paulo';
const DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const VALOR = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DATA = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: FUSO });
const DATA_ISO = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: FUSO });
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO });
const DIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO });

export const formatVibracao = (valor: number): string => DECIMAL.format(valor);
export const formatHora = (instante: string | Date): string => HORA.format(new Date(instante));

export function formatInstante(instante: string, agora = new Date()): string {
  const [dia, hoje] = [toDataDoCampo(instante), toDataDoCampo(agora)];
  if (dia === hoje) return `às ${formatHora(instante)}`;
  const isMesmoAno = dia.slice(0, 4) === hoje.slice(0, 4);
  return `em ${isMesmoAno ? DIA.format(new Date(instante)) : formatData(instante)} às ${formatHora(instante)}`;
}

export const formatReais = (centavos: number): string => REAIS.format(centavos / 100);
export const formatValor = (centavos: number): string => VALOR.format(centavos / 100);
export const formatData = (instante: string): string => DATA.format(new Date(instante));
export const toDataDoCampo = (instante: string | Date): string => DATA_ISO.format(new Date(instante));
export const toFimDoDia = (data: string): string => new Date(`${data}T23:59:59-03:00`).toISOString();

export function toCentavos(texto: string): number | null {
  const valor = texto.replace(/^\s*R\$/, '').trim();
  const [, reais, centavos = ''] = /^(\d{1,9}|[1-9]\d{0,2}(?:\.\d{3}){1,2})(?:,(\d{1,2}))?$/.exec(valor) ?? [];
  if (!reais) return null;
  return Number(reais.replaceAll('.', '') + centavos.padEnd(2, '0')) || null;
}

const formatQuantidade = (quantidade: number, unidade: string): string => `${quantidade} ${unidade}${quantidade === 1 ? '' : 's'}`;

export function formatHoras(horas: number): string {
  const dias = Math.floor(horas / 24);
  const resto = horas % 24;
  if (dias === 0) return formatQuantidade(horas, 'hora');
  return resto === 0 ? formatQuantidade(dias, 'dia') : `${formatQuantidade(dias, 'dia')} e ${formatQuantidade(resto, 'hora')}`;
}
