const FUSO = 'America/Sao_Paulo';
const DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: FUSO });
const DIA = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO });

export const formatVibracao = (valor: number): string => DECIMAL.format(valor);
export const formatHora = (instante: string | Date): string => HORA.format(new Date(instante));

export function formatInstante(instante: string, agora = new Date()): string {
  const dia = DIA.format(new Date(instante));
  return dia === DIA.format(agora) ? `às ${formatHora(instante)}` : `em ${dia} às ${formatHora(instante)}`;
}
