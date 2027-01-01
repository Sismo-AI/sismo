import { findDaEmpresa } from './find-da-empresa.ts';
import type { Dependencias, Leitura, Maquina, Parte } from './tipos.ts';
import { getTipoErro } from './write-registro.ts';

export type Painel = {
  maquinaId: string;
  leitura: Parte<Leitura>;
};

type DependenciasPainel = Pick<Dependencias, 'sensor' | 'writeRegistro'>;

function isLeitura(resposta: unknown): resposta is Leitura {
  return typeof resposta === 'object' && resposta !== null && 'medida' in resposta && 'maquinaId' in resposta && 'empresaId' in resposta;
}

async function readParteLeitura(maquina: Maquina, { sensor, writeRegistro }: DependenciasPainel): Promise<Parte<Leitura>> {
  try {
    const resposta = await sensor.readLeitura(maquina);
    const leitura = isLeitura(resposta) ? findDaEmpresa(resposta, maquina) : null;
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
