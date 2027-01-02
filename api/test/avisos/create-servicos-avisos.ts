import { marshall } from '@aws-sdk/util-dynamodb';
import type { Conta, DependenciasAvisos, MarcaAviso, Registro, RepositorioAvisos } from '../../src/tipos.ts';
import { AGORA, CONTAS, MAQUINAS, ORIGEM } from '../create-dependencias.ts';

type Marca = { estado: string; prazoEm: string };
type Email = { para: string; assunto: string; texto: string; html: string };

const toId = ({ empresaId, usuarioId, momento, avisoId }: MarcaAviso) => [empresaId, usuarioId, momento, avisoId].join('#');

export function createAvisosNaMemoria(marcas = new Map<string, Marca>()): RepositorioAvisos {
  return {
    async claimEnvio(marca, agora) {
      const atual = marcas.get(toId(marca));
      if (atual?.estado === 'enviado') return 'enviado';
      if (atual?.estado === 'enviando' && atual.prazoEm > agora) return 'em_andamento';
      marcas.set(toId(marca), { estado: 'enviando', prazoEm: marca.prazoEm });
      return 'reservado';
    },
    markEnviado: async (marca) => void marcas.set(toId(marca), { estado: 'enviado', prazoEm: marca.prazoEm }),
    markFalhou: async (marca) => void marcas.set(toId(marca), { estado: 'falhou', prazoEm: marca.prazoEm }),
  };
}

export function createServicosAvisos(mudancas: Partial<DependenciasAvisos> = {}) {
  const enviados: Email[] = [];
  const registros: Registro[] = [];
  let esperado = 0;
  const contas: Conta[] = structuredClone(CONTAS);
  const dependencias: DependenciasAvisos = {
    contas: { listContas: async (empresaId) => contas.filter((conta) => conta.empresaId === empresaId) },
    avisos: createAvisosNaMemoria(),
    correio: { sendEmail: async (email) => void enviados.push(email) },
    maquinas: MAQUINAS,
    origemDaTela: ORIGEM,
    getAgora: () => new Date(AGORA.getTime() + esperado),
    wait: async (ms) => void (esperado += ms),
    writeRegistro: (registro) => registros.push(registro),
    ...mudancas,
  };
  return { dependencias, enviados, registros };
}

export const createEventoDaTabela = (...eventos: object[]) => ({
  Records: eventos.map((evento, posicao) => ({
    eventName: 'INSERT',
    dynamodb: { SequenceNumber: String(posicao + 1), NewImage: marshall(evento) },
  })),
});
