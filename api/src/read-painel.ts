import { callServico } from './call-servico.ts';
import { listResumos, readEventos, type ResumoChamado } from './chamados/read-eventos.ts';
import { findDaEmpresa } from './find-da-empresa.ts';
import { Recusa } from './recusa.ts';
import type { Conta, Dependencias, Leitura, Maquina, Parte } from './tipos.ts';
import { toLeitura } from './to-leitura.ts';
import { isObjeto } from './validar.ts';
import { withPrazo } from './with-prazo.ts';
import { getTipoErro } from './write-registro.ts';

export type ChamadoAberto = { chamadoId: string; abertoEm: string };

export type MaquinaPainel = {
  maquinaId: string;
  nome: string;
  leitura: Parte<Leitura>;
  ultimaHora: Parte<Leitura[]>;
  chamado: Parte<ChamadoAberto | null>;
};

export type Painel = { maquinas: MaquinaPainel[] };

type DependenciasPainel = Pick<Dependencias, 'maquinas' | 'sensor' | 'historico' | 'prazoServicoMs' | 'writeRegistro'>;

const toLeituraDa =
  (maquina: Maquina) =>
  (resposta: unknown): Leitura | null => {
    const leitura = findDaEmpresa(toLeitura(resposta), maquina);
    return leitura?.maquinaId === maquina.maquinaId ? leitura : null;
  };

async function readParteLeitura(maquina: Maquina, dependencias: DependenciasPainel): Promise<Parte<Leitura>> {
  const { sensor, prazoServicoMs, writeRegistro } = dependencias;
  try {
    const leitura = toLeituraDa(maquina)(await withPrazo(sensor.readLeitura(maquina), prazoServicoMs));
    if (leitura) return { estado: 'disponivel', dados: leitura };
    writeRegistro({ evento: 'resposta_inesperada', servicoChamado: 'sensor', maquinaId: maquina.maquinaId });
  } catch (erro) {
    writeRegistro({ evento: 'servico_indisponivel', servicoChamado: 'sensor', maquinaId: maquina.maquinaId, tipo: getTipoErro(erro) });
  }
  return { estado: 'indisponivel' };
}

const readUltimaHora = (maquina: Maquina, dependencias: DependenciasPainel): Promise<Parte<Leitura[]>> =>
  callServico(
    {
      servico: 'sensor',
      operacao: 'ultima_hora',
      chamar: () => dependencias.sensor.listLeituras(maquina),
      toDados: (resposta) => {
        if (!isObjeto(resposta) || !Array.isArray(resposta.leituras)) return null;
        const leituras = resposta.leituras.map(toLeituraDa(maquina));
        return leituras.every((leitura) => leitura !== null) ? leituras : null;
      },
    },
    dependencias,
  );

async function readResumos({ empresaId }: Conta, dependencias: DependenciasPainel): Promise<Parte<ResumoChamado[]>> {
  try {
    return { estado: 'disponivel', dados: listResumos(await readEventos({ empresaId }, dependencias)) };
  } catch (erro) {
    if (erro instanceof Recusa) return { estado: 'indisponivel' };
    throw erro;
  }
}

function findChamado(maquinaId: string, resumos: Parte<ResumoChamado[]>): Parte<ChamadoAberto | null> {
  if (resumos.estado !== 'disponivel') return resumos;
  const aberto = resumos.dados.find((resumo) => resumo.maquinaId === maquinaId && resumo.resolvidoEm === null);
  return { estado: 'disponivel', dados: aberto ? { chamadoId: aberto.chamadoId, abertoEm: aberto.abertoEm } : null };
}

export async function readPainel(conta: Conta, dependencias: DependenciasPainel): Promise<Painel> {
  const daEmpresa = dependencias.maquinas.filter((maquina) => findDaEmpresa(maquina, conta));
  if (daEmpresa.length === 0) return { maquinas: [] };
  const resumos = readResumos(conta, dependencias);
  const maquinas = daEmpresa.map(async ({ nome, empresaId, maquinaId }) => {
    const maquina = { empresaId, maquinaId };
    const [leitura, ultimaHora] = await Promise.all([readParteLeitura(maquina, dependencias), readUltimaHora(maquina, dependencias)]);
    return { maquinaId, nome, leitura, ultimaHora, chamado: findChamado(maquinaId, await resumos) };
  });
  return { maquinas: await Promise.all(maquinas) };
}
