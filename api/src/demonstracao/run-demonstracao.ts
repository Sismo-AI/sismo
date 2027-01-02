import { sendAviso } from '../aprovacoes/notify-agente.ts';
import { requireServico } from '../call-servico.ts';
import { listResumos, readEventos, type ResumoChamado } from '../chamados/read-eventos.ts';
import { Recusa } from '../recusa.ts';
import type { AcaoSensor, CenarioDemonstracao, Conta, Dependencias, Maquina, MaquinaCadastrada, Parte } from '../tipos.ts';
import { toAcao, toCenario, toResultadoComando, type ResultadoComando } from './to-demonstracao.ts';

type ComandoAceito = Exclude<ResultadoComando, { erro: string }>;

export type ComandoDaTela = { resultado: ComandoAceito['resultado']; chamadoId?: string; agenteAvisado?: boolean | null };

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

async function sendComando(acao: AcaoSensor, { empresaId, maquinaId }: Maquina, dependencias: Dependencias): Promise<ComandoAceito> {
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

async function readChamadosDaMaquina({ empresaId, maquinaId }: Maquina, dependencias: Dependencias): Promise<Parte<ResumoChamado[]>> {
  const eventos = await readEventos({ empresaId }, dependencias);
  if (eventos.estado !== 'disponivel') return eventos;
  return { estado: 'disponivel', dados: listResumos(eventos.dados).filter((resumo) => resumo.maquinaId === maquinaId) };
}

async function notifyNormalizacao(chamados: ResumoChamado[], dependencias: Dependencias): Promise<boolean> {
  const tentativa = dependencias.getAgora().getTime();
  const avisos = chamados.map(({ chamadoId, empresaId, maquinaId }) =>
    sendAviso(
      { eventoId: `${chamadoId}:normalizada:${tentativa}`, empresaId, maquinaId, chamadoId, motivo: 'maquina_normalizada' },
      dependencias,
    ),
  );
  return (await Promise.all(avisos)).every(Boolean);
}

async function normalizeMaquina(maquina: Maquina, dependencias: Dependencias): Promise<ComandoDaTela> {
  const chamados = await readChamadosDaMaquina(maquina, dependencias);
  const { resultado } = await sendComando('normalizar', maquina, dependencias);
  if (chamados.estado !== 'disponivel') return { resultado, agenteAvisado: false };
  const abertos = chamados.dados.filter(({ resolvidoEm }) => resolvidoEm === null);
  const alvos = abertos.length === 0 && resultado === 'ja_normal' ? chamados.dados.slice(0, 1) : abertos;
  return { resultado, agenteAvisado: alvos.length === 0 ? null : await notifyNormalizacao(alvos, dependencias) };
}

export async function runComando(corpo: unknown, maquina: Maquina, dependencias: Dependencias): Promise<ComandoDaTela> {
  const acao = toAcao(corpo);
  if (!acao) throw new Recusa('pedido_invalido');
  return acao === 'normalizar' ? normalizeMaquina(maquina, dependencias) : sendComando(acao, maquina, dependencias);
}
