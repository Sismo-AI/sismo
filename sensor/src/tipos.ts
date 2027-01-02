export type Maquina = {
  empresaId: string;
  maquinaId: string;
};

export type Medida = {
  grandeza: 'vibracao_rms_mm_s';
  valor: number;
  limiteNormal: number;
};

export type Leitura = Maquina & {
  medidoEm: string;
  medida: Medida;
  normal: boolean;
};

export type Identificadores = {
  alertaId: string;
  chamadoId: string;
};

export type Alerta = Maquina &
  Identificadores & {
    detectadoEm: string;
    medida: Medida;
  };

export type FalhaEncerrada = { detectadoEm: string; fim: string };

export type EstadoFalha = { situacao: 'falha'; alerta: Alerta; alertaEnviado: boolean; falhas: FalhaEncerrada[] };

export type EstadoNormal = { situacao: 'normal'; falhas: FalhaEncerrada[] };

export type EstadoMaquina = EstadoNormal | EstadoFalha;

export type ResultadoDeteccao = {
  estado: EstadoMaquina;
  alertaNovo: Alerta | null;
};

export type AcaoSensor = 'simular_falha' | 'normalizar';

export type ComandoSensor = Maquina & { acao: AcaoSensor };

export type ErroPedido = { erro: 'pedido_invalido' | 'maquina_desconhecida' };

export type ResultadoComando =
  | { resultado: 'alerta_enviado' | 'alerta_ja_enviado'; chamadoId: string }
  | { resultado: 'normalizada' | 'ja_normal' }
  | { erro: 'envio_falhou' | 'estado_mudou' }
  | ErroPedido;

export type ReservaEnvio = { reservaId: string; instante: Date };

export type EtapaChamado = Maquina & {
  eventoId: string;
  chamadoId: string;
  instante: string;
  origem: 'sensor';
  etapa: 'alerta' | 'normalizacao';
  descricao: string;
};

export type LeitorEstado = { getEstado: (maquina: Maquina) => Promise<EstadoMaquina> };

export type RepositorioEstado = LeitorEstado & {
  openFalha: (alerta: Alerta, reserva: ReservaEnvio, etapa: EtapaChamado, falhas: FalhaEncerrada[]) => Promise<boolean>;
  claimEnvio: (alerta: Alerta, reserva: ReservaEnvio) => Promise<boolean>;
  releaseEnvio: (alerta: Alerta, reserva: ReservaEnvio) => Promise<void>;
  confirmEnvio: (alerta: Alerta) => Promise<boolean>;
  closeFalha: (estado: EstadoFalha, etapa: EtapaChamado, falhas: FalhaEncerrada[]) => Promise<boolean>;
};

export type FilaAlertas = {
  sendAlerta: (alerta: Alerta) => Promise<boolean>;
};

export type ResultadoLeitura = Leitura | ErroPedido;

export type ResultadoUltimaHora = { leituras: Leitura[] } | ErroPedido;

export type Registro = { evento: string } & Record<string, unknown>;

export type Dependencias = {
  repositorio: RepositorioEstado;
  fila: FilaAlertas;
  getInstante: () => Date;
  createIdentificadores: () => Identificadores;
  createReservaId: () => string;
  writeRegistro: (registro: Registro) => void;
};

export type DependenciasConsulta = Pick<Dependencias, 'getInstante' | 'writeRegistro'> & { repositorio: LeitorEstado };
