import type { ClienteApi, Conta, Leitura, MaquinaPainel, Painel, Parte } from '../tipos.ts';
import { createChamadosSimulados } from './create-chamados-simulados.ts';
import { createChatSimulado } from './create-chat-simulado.ts';
import { createComprasSimuladas } from './create-compras-simuladas.ts';

export const CENARIOS = ['normal', 'alerta', 'sensor-fora', 'vazio', 'api-fora', 'uma-maquina', 'sem-maquina'] as const;
export type Cenario = (typeof CENARIOS)[number];

export const CONTAS: Conta[] = [
  { nome: 'Ana', email: 'ana@fabrica.exemplo', papel: 'administrador' },
  { nome: 'Bia', email: 'bia@fabrica.exemplo', papel: 'comum' },
  { nome: 'Davi', email: 'davi@sismo.exemplo', papel: 'desenvolvedor' },
  { nome: 'Nova', email: 'nova@fabrica.exemplo', papel: 'comum' },
];

const NORMAL = [2.1, 2.2, 2, 2.1, 2.3, 2.1, 2.2, 2, 2.2, 2.1, 2.1, 2.2];
const FALHA = [2.1, 2.2, 2, 2.1, 2.3, 2.4, 2.9, 3.6, 4.7, 5.9, 7.1, 7.8];
const CINCO_MINUTOS_MS = 300_000;

const disponivel = <T>(dados: T): Parte<T> => ({ estado: 'disponivel', dados });

const MAQUINAS = [
  { maquinaId: 'maq-b110', nome: 'Bomba B-110' },
  { maquinaId: 'maq-m204', nome: 'Motor M-204' },
  { maquinaId: 'maq-c305', nome: 'Compressor C-305' },
];
const COM_PROBLEMA = 'maq-m204';

function createLeituras(maquinaId: string, valores: number[], agora: number): Leitura[] {
  return valores.map((valor, posicao) => ({
    empresaId: 'emp-alimentos-ficticia',
    maquinaId,
    medidoEm: new Date(agora - (valores.length - 1 - posicao) * CINCO_MINUTOS_MS).toISOString(),
    medida: { grandeza: 'vibracao_rms_mm_s', valor, limiteNormal: 4.5 },
    normal: valor <= 4.5,
  }));
}

function createMaquina({ maquinaId, nome }: (typeof MAQUINAS)[number], cenario: Cenario, agora: number): MaquinaPainel {
  const leituras = createLeituras(maquinaId, cenario === 'alerta' ? FALHA : NORMAL, agora);
  const atual = leituras.at(-1);
  const chamado = cenario === 'alerta' ? { chamadoId: 'cha-1042', abertoEm: new Date(agora - CINCO_MINUTOS_MS * 3).toISOString() } : null;
  const semSensor = cenario === 'sensor-fora' || !atual;
  return {
    maquinaId,
    nome,
    leitura: semSensor ? { estado: 'indisponivel' } : disponivel(atual),
    ultimaHora: semSensor ? { estado: 'indisponivel' } : disponivel(cenario === 'vazio' ? [] : leituras),
    chamado: disponivel(chamado),
  };
}

function createPainel(cenario: Cenario, agora: number): Painel {
  if (cenario === 'sem-maquina') return { maquinas: [] };
  const maquinas = cenario === 'uma-maquina' ? MAQUINAS.filter(({ maquinaId }) => maquinaId === COM_PROBLEMA) : MAQUINAS;
  return {
    maquinas: maquinas.map((maquina) => createMaquina(maquina, maquina.maquinaId === COM_PROBLEMA ? cenario : 'normal', agora)),
  };
}

export function createClienteSimulado(getToken: () => Promise<string | null>, getInicial: () => Cenario): ClienteApi {
  let comandado: Cenario | null = null;
  const getCenario = () => (getInicial() === 'api-fora' ? 'api-fora' : (comandado ?? getInicial()));
  const getSituacao = () => {
    const cenario = getCenario();
    return cenario === 'api-fora' ? 'fora' : cenario === 'vazio' ? 'vazio' : 'normal';
  };
  const getConta: ClienteApi['getConta'] = async () => {
    const email = await getToken();
    const conta = CONTAS.find((item) => item.email === email);
    return conta ? { dados: conta } : { erro: 'sessao_encerrada' };
  };
  return {
    ...createChatSimulado({ getConta, isForaDoAr: () => getCenario() === 'api-fora' }),
    ...createComprasSimuladas(getSituacao),
    ...createChamadosSimulados(getSituacao),
    getConta,
    async getDemonstracao() {
      const email = await getToken();
      const isDesenvolvedor = CONTAS.some((conta) => conta.email === email && conta.papel === 'desenvolvedor');
      return isDesenvolvedor ? { dados: { maquinaNome: 'Motor M-204' } } : { erro: 'sem_acesso' };
    },
    changeCenario: async (cenario) => ({ dados: { cenario } }),
    async runComando(acao) {
      const proximo = acao === 'simular_falha' ? 'alerta' : 'normal';
      const isRepetido = getCenario() === proximo;
      comandado = proximo;
      if (acao === 'simular_falha') return { dados: { resultado: isRepetido ? 'alerta_ja_enviado' : 'alerta_enviado' } };
      return { dados: { resultado: isRepetido ? 'ja_normal' : 'normalizada' } };
    },
    async getPainel() {
      const cenario = getCenario();
      return cenario === 'api-fora' ? { erro: 'indisponivel' } : { dados: createPainel(cenario, Date.now()) };
    },
  };
}
