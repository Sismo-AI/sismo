import { requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { CenarioDemonstracao, Conta, Dependencias, MaquinaCadastrada } from '../tipos.ts';
import { toAcao, toCenario, toResultadoComando, type ResultadoComando } from './to-demonstracao.ts';

export function requireDemonstracao({ empresaId }: Conta, { demonstracao, maquinas }: Dependencias): MaquinaCadastrada {
  const maquina = maquinas.find((item) => item.empresaId === empresaId && item.maquinaId === demonstracao?.maquinaId);
  if (!maquina) throw new Recusa('nao_encontrado');
  return maquina;
}

export async function changeCenario(corpo: unknown, dependencias: Dependencias): Promise<CenarioDemonstracao> {
  const cenario = toCenario(corpo);
  if (!cenario) throw new Recusa('pedido_invalido');
  return requireServico(
    {
      servico: 'vendedor',
      operacao: 'trocar_cenario',
      chamar: () => dependencias.vendedor.changeCenario({ cenario }),
      toDados: (resposta) => (toCenario(resposta) === cenario ? cenario : null),
    },
    dependencias,
  );
}

export async function runComando(
  corpo: unknown,
  { empresaId, maquinaId }: MaquinaCadastrada,
  dependencias: Dependencias,
): Promise<Exclude<ResultadoComando, { erro: string }>> {
  const acao = toAcao(corpo);
  if (!acao) throw new Recusa('pedido_invalido');
  const resposta = await requireServico(
    {
      servico: 'sensor',
      operacao: acao,
      chamar: () => dependencias.sensor.runComando({ empresaId, maquinaId, acao }),
      toDados: (dados) => toResultadoComando(dados, acao),
    },
    dependencias,
  );
  if ('erro' in resposta) throw new Recusa(resposta.erro);
  return resposta;
}
