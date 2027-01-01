export type Papel = 'administrador' | 'comum' | 'desenvolvedor';

export type Identidade = {
  empresaId: string;
  usuarioId: string;
};

export type Conta = Identidade & {
  nome: string;
  email: string;
  papel: Papel;
};

export type Maquina = {
  empresaId: string;
  maquinaId: string;
};

export type MaquinaCadastrada = Maquina & { nome: string };

export type Leitura = Maquina & {
  medidoEm: string;
  medida: { grandeza: 'vibracao_rms_mm_s'; valor: number; limiteNormal: number };
  normal: boolean;
};

export type Parte<T> = { estado: 'disponivel'; dados: T } | { estado: 'indisponivel' };

export type ResultadoLogin = { identidade: Identidade } | { erro: 'token_invalido' };

export type VerificadorToken = (token: string) => Promise<ResultadoLogin>;

export type RepositorioContas = {
  getConta: (identidade: Identidade) => Promise<Conta | null>;
};

export type ServicoSensor = {
  readLeitura: (maquina: Maquina) => Promise<unknown>;
};

export type Registro = { evento: string } & Record<string, unknown>;

export type Dependencias = {
  verifyToken: VerificadorToken;
  contas: RepositorioContas;
  sensor: ServicoSensor;
  maquinas: MaquinaCadastrada[];
  origemDaTela: string;
  prazoServicoMs: number;
  writeRegistro: (registro: Registro) => void;
};

export type Ambiente = {
  Variables: { conta: Conta };
};
