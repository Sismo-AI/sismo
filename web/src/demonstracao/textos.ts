import type { AcaoSensor, CenarioDemonstracao, ResultadoComando } from '../tipos.ts';

export const CENARIOS: { cenario: CenarioDemonstracao; nome: string; texto: string }[] = [
  { cenario: 'reparo_concluido', nome: 'Reparo concluído', texto: 'O agente compra dentro do limite.' },
  { cenario: 'compra_bloqueada', nome: 'Compra bloqueada', texto: 'A peça custa mais que o limite e espera um administrador.' },
  {
    cenario: 'confirmacao_perdida',
    nome: 'Confirmação perdida',
    texto: 'O fornecedor recebe e não responde na primeira vez. A cobrança é uma só.',
  },
];

export const ACOES: { acao: AcaoSensor; nome: string }[] = [
  { acao: 'simular_falha', nome: 'Simular falha' },
  { acao: 'normalizar', nome: 'Normalizar máquina' },
];

const RESULTADOS: Record<ResultadoComando['resultado'], string> = {
  alerta_enviado: 'Falha simulada. O agente foi avisado, e o painel muda em alguns segundos.',
  alerta_ja_enviado: 'A máquina já estava em falha. Nenhum chamado novo foi aberto.',
  normalizada: 'Máquina normalizada. O painel muda em alguns segundos.',
  ja_normal: 'A máquina já estava normal.',
};

const SEM_AVISO = 'A máquina está normal, mas o agente não foi avisado, e o chamado pode continuar aberto. Normalize de novo para avisar.';

export const getTextoResultado = ({ resultado, agenteAvisado }: ResultadoComando): string =>
  agenteAvisado === false ? SEM_AVISO : RESULTADOS[resultado];

export const getTextoCenario = (escolhido: CenarioDemonstracao): string => {
  const item = CENARIOS.find(({ cenario }) => cenario === escolhido);
  return `Cenário "${item?.nome}" vale para as próximas ofertas. ${item?.texto}`;
};
