import {
  isCenarioDemonstracao,
  type CenarioDemonstracao,
  type RepositorioCenarioDemonstracao,
  type ResultadoTrocaCenario,
} from './tipos.ts';

export function createRepositorioCenarioEmMemoria(inicial: CenarioDemonstracao = 'reparo_concluido'): RepositorioCenarioDemonstracao {
  let atual: CenarioDemonstracao = inicial;
  return {
    async getCenario(): Promise<CenarioDemonstracao> {
      return atual;
    },
    async setCenario(cenario: CenarioDemonstracao): Promise<void> {
      atual = cenario;
    },
  };
}

export async function changeCenarioDemonstracao(
  entrada: unknown,
  opcoes: {
    readonly demonstracaoAtiva: boolean;
    readonly repositorio: RepositorioCenarioDemonstracao;
  },
): Promise<ResultadoTrocaCenario> {
  if (!opcoes.demonstracaoAtiva) {
    return {
      ok: false,
      erro: 'demonstracao_desativada',
      mensagem: 'A troca de cenário está desativada neste ambiente.',
    };
  }
  if (typeof entrada !== 'object' || entrada === null || Array.isArray(entrada)) {
    return {
      ok: false,
      erro: 'cenario_invalido',
      mensagem: 'Informe um objeto com o campo cenario.',
    };
  }
  const chaves = Object.keys(entrada);
  const cenario = (entrada as Record<string, unknown>).cenario;
  if (chaves.length !== 1 || chaves[0] !== 'cenario' || !isCenarioDemonstracao(cenario)) {
    return {
      ok: false,
      erro: 'cenario_invalido',
      mensagem: 'Cenário de demonstração inválido.',
    };
  }
  await opcoes.repositorio.setCenario(cenario);
  return { ok: true, cenario };
}
