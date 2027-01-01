import { findDaEmpresa } from './find-da-empresa.ts';
import type { Dependencias, Leitura, Maquina, Parte } from './tipos.ts';
import { toLeitura } from './to-leitura.ts';
import { withPrazo } from './with-prazo.ts';
import { getTipoErro } from './write-registro.ts';

export type Painel = {
  maquinaId: string;
  leitura: Parte<Leitura>;
};

type DependenciasPainel = Pick<Dependencias, 'sensor' | 'prazoServicoMs' | 'writeRegistro'>;

async function readParteLeitura(maquina: Maquina, dependencias: DependenciasPainel): Promise<Parte<Leitura>> {
  const { sensor, prazoServicoMs, writeRegistro } = dependencias;
  try {
    const leitura = findDaEmpresa(toLeitura(await withPrazo(sensor.readLeitura(maquina), prazoServicoMs)), maquina);
    if (leitura?.maquinaId === maquina.maquinaId) return { estado: 'disponivel', dados: leitura };
    writeRegistro({ evento: 'resposta_inesperada', servicoChamado: 'sensor' });
  } catch (erro) {
    writeRegistro({ evento: 'servico_indisponivel', servicoChamado: 'sensor', tipo: getTipoErro(erro) });
  }
  return { estado: 'indisponivel' };
}

export async function readPainel(maquina: Maquina, dependencias: DependenciasPainel): Promise<Painel> {
  return { maquinaId: maquina.maquinaId, leitura: await readParteLeitura(maquina, dependencias) };
}
