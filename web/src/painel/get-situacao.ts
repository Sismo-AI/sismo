import type { NomeCena } from '../cena/paletas.ts';
import type { NomeIcone } from '../icone.tsx';
import type { MaquinaPainel } from '../tipos.ts';
import type { EstadoPainel } from './use-painel.ts';

export type Situacao = { cena: NomeCena; icone: NomeIcone; nome: string; texto: string };

const SITUACOES = {
  carregando: { cena: 'carregando', icone: 'carregando', nome: 'Carregando', texto: 'Buscando os dados das máquinas.' },
  erro: { cena: 'erro', icone: 'erro', nome: 'Sem conexão', texto: 'Não conseguimos buscar os dados. Vamos tentar de novo sozinhos.' },
  semAcesso: {
    cena: 'erro',
    icone: 'erro',
    nome: 'Sem acesso',
    texto: 'Esta conta não pode mais ver o painel. Fale com um administrador.',
  },
  semMaquina: { cena: 'vazio', icone: 'vazio', nome: 'Nenhuma máquina', texto: 'Sua empresa ainda não tem uma máquina ligada ao Sismo.' },
  semSensor: { cena: 'vazio', icone: 'vazio', nome: 'Sensor sem resposta', texto: 'Não sabemos a vibração desta máquina agora.' },
  alerta: { cena: 'alerta', icone: 'alerta', nome: 'Alerta', texto: 'A vibração passou do limite normal.' },
  normal: { cena: 'normal', icone: 'normal', nome: 'Normal', texto: 'A vibração está dentro do limite.' },
} satisfies Record<string, Situacao>;

const URGENCIA: Situacao[] = [SITUACOES.alerta, SITUACOES.semSensor, SITUACOES.normal];

export function getSituacaoMaquina({ leitura }: MaquinaPainel): Situacao {
  if (leitura.estado === 'indisponivel') return SITUACOES.semSensor;
  return leitura.dados.normal ? SITUACOES.normal : SITUACOES.alerta;
}

export function getSituacao({ painel, erro }: EstadoPainel, maquina: MaquinaPainel | undefined): Situacao {
  if (erro === 'sem_acesso') return SITUACOES.semAcesso;
  if (erro) return SITUACOES.erro;
  if (!painel) return SITUACOES.carregando;
  return maquina ? getSituacaoMaquina(maquina) : SITUACOES.semMaquina;
}

const getUrgencia = (maquina: MaquinaPainel): number => URGENCIA.indexOf(getSituacaoMaquina(maquina));

export const sortPorUrgencia = (maquinas: MaquinaPainel[]): MaquinaPainel[] =>
  maquinas.toSorted((uma, outra) => getUrgencia(uma) - getUrgencia(outra));
