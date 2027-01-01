export type Papel = 'administrador' | 'comum' | 'desenvolvedor';

export type Conta = { nome: string; email: string; papel: Papel };

export type Leitura = {
  empresaId: string;
  maquinaId: string;
  medidoEm: string;
  medida: { grandeza: 'vibracao_rms_mm_s'; valor: number; limiteNormal: number };
  normal: boolean;
};

export type ChamadoAberto = { chamadoId: string; abertoEm: string };

export type Parte<T> = { estado: 'disponivel'; dados: T } | { estado: 'indisponivel' };

export type MaquinaPainel = {
  maquinaId: string;
  nome: string;
  leitura: Parte<Leitura>;
  ultimaHora?: Parte<Leitura[]>;
  chamado?: Parte<ChamadoAberto | null>;
};

export type Painel = { maquinas: MaquinaPainel[] };

export type ErroApi = 'sessao_encerrada' | 'sem_acesso' | 'nao_encontrado' | 'indisponivel';

export type Resposta<T> = { dados: T } | { erro: ErroApi };

export type ClienteApi = {
  getConta: () => Promise<Resposta<Conta>>;
  getPainel: () => Promise<Resposta<Painel>>;
};

export type ResultadoEntrada = 'dentro' | 'nova_senha' | 'recusada' | 'bloqueada' | 'indisponivel';

export type ResultadoSenha = 'dentro' | 'senha_fraca' | 'prazo_vencido' | 'indisponivel';

export type Acesso = {
  hasSessao: () => Promise<boolean>;
  startSessao: (email: string, senha: string) => Promise<ResultadoEntrada>;
  defineSenha: (senha: string) => Promise<ResultadoSenha>;
  getToken: () => Promise<string | null>;
  endSessao: () => Promise<void>;
};
