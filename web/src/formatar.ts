const DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const HORA = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export const formatVibracao = (valor: number): string => DECIMAL.format(valor);
export const formatHora = (instante: string | Date): string => HORA.format(new Date(instante));
