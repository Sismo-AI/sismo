import { callServico, requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Autorizacao, Conta, Dependencias, Fornecedor, Maquina, MaquinaCadastrada, Parte } from '../tipos.ts';
import { toAutorizacaoDaMaquina, toListaFornecedores, toSaldo } from './to-autorizacao.ts';

export type Gastos = { gastoCentavos: number; reservadoCentavos: number };
export type Limites = { autorizacao: Autorizacao | null; gastos: Parte<Gastos> | null };

export function requireMaquina(maquinaId: unknown, conta: Conta, maquinas: MaquinaCadastrada[]): Maquina {
  const maquina = maquinas.find((item) => item.empresaId === conta.empresaId && item.maquinaId === maquinaId);
  if (!maquina) throw new Recusa('nao_encontrado');
  return { empresaId: maquina.empresaId, maquinaId: maquina.maquinaId };
}

async function readGastos({ empresaId, autorizacaoId }: Autorizacao, dependencias: Dependencias): Promise<Parte<Gastos>> {
  return callServico(
    {
      servico: 'pagamentos',
      operacao: 'saldo',
      chamar: () => dependencias.pagamentos.readSaldo({ empresaId, autorizacaoId }),
      toDados: (resposta) => {
        const saldo = toSaldo(resposta);
        if (saldo?.empresaId !== empresaId || saldo.autorizacaoId !== autorizacaoId) return null;
        return { gastoCentavos: saldo.gastoCentavos, reservadoCentavos: saldo.reservadoCentavos };
      },
    },
    dependencias,
  );
}

export async function readLimites(maquina: Maquina, dependencias: Dependencias): Promise<Limites> {
  const { autorizacao } = await requireServico(
    {
      servico: 'mandatos',
      operacao: 'autorizacao_da_maquina',
      chamar: () => dependencias.mandatos.readAutorizacao(maquina),
      toDados: (resposta) => {
        const dados = toAutorizacaoDaMaquina(resposta);
        if (!dados?.autorizacao) return dados;
        const { empresaId, maquinaId } = dados.autorizacao;
        return empresaId === maquina.empresaId && maquinaId === maquina.maquinaId ? dados : null;
      },
    },
    dependencias,
  );
  return { autorizacao, gastos: autorizacao && (await readGastos(autorizacao, dependencias)) };
}

export const readFornecedores = ({ empresaId }: Conta, dependencias: Dependencias): Promise<Fornecedor[]> =>
  requireServico(
    {
      servico: 'pagamentos',
      operacao: 'fornecedores',
      chamar: () => dependencias.pagamentos.listFornecedores({ empresaId }),
      toDados: toListaFornecedores,
    },
    dependencias,
  );
