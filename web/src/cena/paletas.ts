export type Paleta = { ceu: string; meio: string; brilho: string; sol: string; tremor: number };

export const PALETAS = {
  login: { ceu: '#0D1130', meio: '#55265F', brilho: '#FF7A45', sol: '#FFE3A8', tremor: 0.35 },
  normal: { ceu: '#03232B', meio: '#0B5560', brilho: '#4FD6D2', sol: '#DDFFFA', tremor: 0.03 },
  alerta: { ceu: '#230709', meio: '#6B1A10', brilho: '#FF8A3A', sol: '#FFE0A6', tremor: 1 },
  vazio: { ceu: '#12171A', meio: '#37434A', brilho: '#B4C2C9', sol: '#EDF2F4', tremor: 0 },
  carregando: { ceu: '#07182A', meio: '#1F4B72', brilho: '#93CCF5', sol: '#E6F5FF', tremor: 0.08 },
  erro: { ceu: '#25040A', meio: '#7A101E', brilho: '#FF8089', sol: '#FFDADC', tremor: 0.4 },
} satisfies Record<string, Paleta>;

export type NomeCena = keyof typeof PALETAS;
