import { findDaEmpresa } from './find-da-empresa.ts';
import type { Conta, Dependencias, Leitura, Maquina, MaquinaCadastrada, Parte } from './tipos.ts';
import { toLeitura } from './to-leitura.ts';
import { withPrazo } from './with-prazo.ts';
import { getTipoErro } from './write-registro.ts';

export type MaquinaPainel = {
  maquinaId: string;
  nome: string;
  leitura: Parte<Leitura>;
};

export type Painel = { maquinas: MaquinaPainel[] };

type DependenciasPainel = Pick<Dependencias, 'maquinas' | 'sensor' | 'prazoServicoMs' | 'writeRegistro'>;

async function readParteLeitura(maquina: Maquina, dependencias: DependenciasPainel): Promise<Parte<Leitura>> {
  const { sensor, prazoServicoMs, writeRegistro } = dependencias;
  try {
    const leitura = findDaEmpresa(toLeitura(await withPrazo(sensor.readLeitura(maquina), prazoServicoMs)), maquina);
    if (leitura?.maquinaId === maquina.maquinaId) return { estado: 'disponivel', dados: leitura };
    writeRegistro({ evento: 'resposta_inesperada', servicoChamado: 'sensor', maquinaId: maquina.maquinaId });
  } catch (erro) {
    writeRegistro({ evento: 'servico_indisponivel', servicoChamado: 'sensor', maquinaId: maquina.maquinaId, tipo: getTipoErro(erro) });
  }
  return { estado: 'indisponivel' };
}

async function readMaquina({ nome, empresaId, maquinaId }: MaquinaCadastrada, dependencias: DependenciasPainel): Promise<MaquinaPainel> {
  return { maquinaId, nome, leitura: await readParteLeitura({ empresaId, maquinaId }, dependencias) };
}

export async function readPainel(conta: Conta, dependencias: DependenciasPainel): Promise<Painel> {
  const daEmpresa = dependencias.maquinas.filter((maquina) => findDaEmpresa(maquina, conta));
  return { maquinas: await Promise.all(daEmpresa.map((maquina) => readMaquina(maquina, dependencias))) };
}
