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

export type EstadoMaquina = { situacao: 'normal' } | { situacao: 'falha'; alerta: Alerta };

export type ResultadoDeteccao = {
  estado: EstadoMaquina;
  alertaNovo: Alerta | null;
};
