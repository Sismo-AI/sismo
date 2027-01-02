export type TipoCompra = 'diagnostico' | 'peca' | 'tecnico';

export type CenarioDemonstracao = 'reparo_concluido' | 'compra_bloqueada' | 'confirmacao_perdida';

export type PerfilLaudoDiagnostico = 'falha_5_dias' | 'falha_1_dia' | 'parafuso_solto' | 'rampa_transitoria' | 'diagnostico_incerto';

interface OfertaBase {
  readonly ofertaId: string;
  readonly fornecedorId: string;
  readonly descricao: string;
  readonly precoCentavos: number;
  readonly prazoHoras: number;
  readonly validaAte: string;
}

export interface OfertaDiagnostico extends OfertaBase {
  readonly tipo: 'diagnostico';
}

export interface OfertaPeca extends OfertaBase {
  readonly tipo: 'peca';
  readonly codigoPeca: string;
}

export interface OfertaTecnico extends OfertaBase {
  readonly tipo: 'tecnico';
  readonly atendimentoEm: string;
}

export type Oferta = OfertaDiagnostico | OfertaPeca | OfertaTecnico;

export interface LaudoDiagnosticoComPeca {
  readonly causaProvavel: string;
  readonly confianca: number;
  readonly diasAteFalha: number;
  readonly precisaPeca: true;
  readonly codigoPeca: string;
}

export interface LaudoDiagnosticoSemPeca {
  readonly causaProvavel: string;
  readonly confianca: number;
  readonly diasAteFalha: number;
  readonly precisaPeca: false;
}

export type LaudoDiagnostico = LaudoDiagnosticoComPeca | LaudoDiagnosticoSemPeca;

interface EntregaBase {
  readonly comprovanteId: string;
  readonly ofertaId: string;
  readonly fornecedorId: string;
  readonly entregueEm: string;
}

export interface EntregaDiagnostico extends EntregaBase {
  readonly tipo: 'diagnostico';
  readonly diagnostico: LaudoDiagnostico;
}

export interface EntregaPeca extends EntregaBase {
  readonly tipo: 'peca';
  readonly previsaoEntregaEm: string;
}

export interface EntregaTecnico extends EntregaBase {
  readonly tipo: 'tecnico';
  readonly agendadoPara: string;
}

export type Entrega = EntregaDiagnostico | EntregaPeca | EntregaTecnico;

export interface RegistroEntrega {
  readonly identificadorPagamento: string;
  readonly ofertaId: string;
  readonly hashEnvelope: string;
  readonly entrega: Entrega;
  readonly cabecalhoRespostaPagamento: string;
  readonly simulouPerdaConfirmacao: boolean;
}

export interface RepositorioEntregas {
  findPorIdentificador(identificadorPagamento: string): Promise<RegistroEntrega | null>;
  saveEntrega(registro: RegistroEntrega): Promise<RegistroEntrega>;
}

export interface FiltroOfertas {
  readonly tipo?: TipoCompra;
  readonly codigoPeca?: string;
}

export interface RepositorioCenarioDemonstracao {
  getCenario(): Promise<CenarioDemonstracao>;
  setCenario(cenario: CenarioDemonstracao): Promise<void>;
}

export type ErroCenarioDemonstracao = 'demonstracao_desativada' | 'cenario_invalido';

export type ResultadoTrocaCenario =
  | { readonly ok: true; readonly cenario: CenarioDemonstracao }
  | { readonly ok: false; readonly erro: ErroCenarioDemonstracao; readonly mensagem: string };

export const TIPOS_COMPRA: readonly TipoCompra[] = ['diagnostico', 'peca', 'tecnico'];

export const CENARIOS_DEMONSTRACAO: readonly CenarioDemonstracao[] = ['reparo_concluido', 'compra_bloqueada', 'confirmacao_perdida'];

export const isTipoCompra = (valor: string): valor is TipoCompra => (TIPOS_COMPRA as readonly string[]).includes(valor);

export const isCenarioDemonstracao = (valor: unknown): valor is CenarioDemonstracao =>
  typeof valor === 'string' && (CENARIOS_DEMONSTRACAO as readonly string[]).includes(valor);
