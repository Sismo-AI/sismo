import { requireServico } from '../call-servico.ts';
import { Recusa } from '../recusa.ts';
import type { Autorizacao, Conta, Dependencias, Fornecedor } from '../tipos.ts';
import { isCentavos, isInstante, isObjeto } from '../validar.ts';
import { readFornecedores, requireMaquina } from './read-autorizacao.ts';
import { toAutorizacao } from './to-autorizacao.ts';

const MAXIMO_FORNECEDORES = 20;

function chooseFornecedores(escolhidos: unknown[], cadastrados: Fornecedor[]): Fornecedor[] {
  const fornecedores = cadastrados.filter(({ fornecedorId }) => escolhidos.includes(fornecedorId));
  if (fornecedores.length !== new Set(escolhidos).size || fornecedores.length > MAXIMO_FORNECEDORES) throw new Recusa('pedido_invalido');
  return fornecedores;
}

export async function createAutorizacao(corpo: unknown, conta: Conta, dependencias: Dependencias): Promise<Autorizacao> {
  if (!isObjeto(corpo)) throw new Recusa('pedido_invalido');
  const maquina = requireMaquina(corpo.maquinaId, conta, dependencias.maquinas);
  const { limitePorCompraCentavos, orcamentoTotalCentavos, validaAte } = corpo;
  if (!isCentavos(limitePorCompraCentavos) || !isCentavos(orcamentoTotalCentavos) || !isInstante(validaAte)) {
    throw new Recusa('pedido_invalido');
  }
  if (limitePorCompraCentavos > orcamentoTotalCentavos) throw new Recusa('limite_maior_que_orcamento');
  if (Date.parse(validaAte) <= dependencias.getAgora().getTime()) throw new Recusa('validade_passada');
  if (!Array.isArray(corpo.fornecedores) || corpo.fornecedores.length === 0) throw new Recusa('sem_fornecedor');
  const fornecedores = chooseFornecedores(corpo.fornecedores, await readFornecedores(conta, dependencias));
  const pedido = { ...maquina, usuarioId: conta.usuarioId, limitePorCompraCentavos, orcamentoTotalCentavos, fornecedores, validaAte };
  const autorizacao = await requireServico(
    {
      servico: 'mandatos',
      operacao: 'criar_autorizacao',
      chamar: () => dependencias.mandatos.createAutorizacao(pedido),
      toDados: (resposta) => {
        const criada = toAutorizacao(resposta);
        return criada?.empresaId === maquina.empresaId && criada.maquinaId === maquina.maquinaId && criada.estado === 'ativa'
          ? criada
          : null;
      },
    },
    dependencias,
  );
  dependencias.writeRegistro({
    evento: 'autorizacao_criada',
    autorizacaoId: autorizacao.autorizacaoId,
    maquinaId: maquina.maquinaId,
    usuarioId: conta.usuarioId,
  });
  return autorizacao;
}
