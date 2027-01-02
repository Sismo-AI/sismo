import { createApp } from '../src/create-app.ts';
import type { Conta, Dependencias, Leitura, Maquina, MaquinaCadastrada, Registro } from '../src/tipos.ts';
import { createConversaNaMemoria } from './chat/create-conversa-na-memoria.ts';
import { createAcessoNaMemoria, createEquipeNaMemoria } from './equipe/create-equipe-na-memoria.ts';
import { createToken, verifyToken } from './create-tokens.ts';
import { readContrato } from './load-contratos.ts';

export const ORIGEM = 'https://tela.exemplo';
export const maquina: Maquina = { empresaId: 'emp-alimentos-ficticia', maquinaId: 'maq-m204' };
export const maquinaDeOutraEmpresa: Maquina = { empresaId: 'emp-outra', maquinaId: 'maq-outra' };
export const segundaMaquina: Maquina = { ...maquina, maquinaId: 'maq-b110' };

export const MAQUINAS: MaquinaCadastrada[] = [
  { ...maquina, nome: 'Motor M-204' },
  { ...maquinaDeOutraEmpresa, nome: 'Prensa' },
];

export const CONTAS: Conta[] = [
  { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-ana', nome: 'Ana', email: 'ana@exemplo.com', papel: 'administrador' },
  { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-bia', nome: 'Bia', email: 'bia@exemplo.com', papel: 'comum' },
  { empresaId: 'emp-alimentos-ficticia', usuarioId: 'usu-dev', nome: 'Dev', email: 'dev@exemplo.com', papel: 'desenvolvedor' },
  { empresaId: 'emp-outra', usuarioId: 'usu-caio', nome: 'Caio', email: 'caio@exemplo.com', papel: 'administrador' },
  { empresaId: 'emp-sem-maquina', usuarioId: 'usu-eva', nome: 'Eva', email: 'eva@exemplo.com', papel: 'comum' },
];

export const AGORA = new Date('2026-12-29T12:10:00Z');
export const exemplo: Leitura = readContrato('exemplos/leitura/valido-normalizada.json');

export type Chamada = { operacao: string; pedido: unknown };

export function createDependencias(mudancas: Partial<Dependencias> = {}) {
  const registros: Registro[] = [];
  const pedidos: Maquina[] = [];
  const contas = structuredClone(CONTAS);
  const chamadas: Chamada[] = [];
  const senhas: string[] = [];
  const registrar =
    (operacao: string, resposta: unknown) =>
    async (pedido: unknown): Promise<unknown> => {
      chamadas.push({ operacao, pedido });
      return resposta;
    };
  const dependencias: Dependencias = {
    verifyToken,
    contas: {
      getConta: async ({ empresaId, usuarioId }) =>
        contas.find((conta) => conta.empresaId === empresaId && conta.usuarioId === usuarioId) ?? null,
      listContas: async (empresaId) => contas.filter((conta) => conta.empresaId === empresaId),
    },
    equipe: createEquipeNaMemoria(contas),
    acesso: createAcessoNaMemoria(contas, senhas).acesso,
    sensor: {
      readLeitura: async (pedido) => {
        pedidos.push(pedido);
        return { ...exemplo, ...pedido };
      },
      runComando: registrar('runComando', readContrato('exemplos/resultado-comando/valido-alerta-enviado.json')),
      listLeituras: async (pedido) => ({ leituras: [{ ...exemplo, ...pedido }] }),
    },
    historico: { listEventos: async () => [] },
    mandatos: {
      readAutorizacao: registrar('readAutorizacao', readContrato('exemplos/autorizacao-da-maquina/valido-ativa.json')),
      createAutorizacao: registrar('createAutorizacao', readContrato('exemplos/autorizacao/valido-ativa.json')),
      listAprovacoes: registrar('listAprovacoes', readContrato('exemplos/lista-aprovacoes/valido-uma-pendente.json')),
      decideAprovacao: registrar('decideAprovacao', null),
      reopenAprovacao: registrar('reopenAprovacao', null),
    },
    pagamentos: {
      readSaldo: registrar('readSaldo', readContrato('exemplos/saldo/valido-com-reserva.json')),
      listFornecedores: registrar('listFornecedores', readContrato('exemplos/lista-fornecedores/valido-demonstracao.json')),
      listCompras: registrar('listCompras', { compras: [] }),
      resumeCompra: registrar('resumeCompra', readContrato('exemplos/resultado-compra/valido-confirmada.json')),
    },
    agente: { continueChamado: registrar('continueChamado', undefined) },
    vendedor: { changeCenario: registrar('changeCenario', readContrato('exemplos/cenario-demonstracao/valido-compra-bloqueada.json')) },
    conversa: createConversaNaMemoria(),
    chat: { startResposta: registrar('startResposta', undefined) },
    demonstracao: { maquinaId: maquina.maquinaId },
    maquinas: MAQUINAS,
    origemDaTela: ORIGEM,
    prazoServicoMs: 1000,
    prazoCompraMs: 1000,
    getAgora: () => AGORA,
    writeRegistro: (registro) => registros.push(registro),
    ...mudancas,
  };
  return { dependencias, app: createApp(dependencias), contas, registros, pedidos, chamadas, senhas };
}

export const loginComo = (usuarioId: string, empresaId = maquina.empresaId) => ({
  headers: { Authorization: `Bearer ${createToken({ sub: usuarioId, 'custom:empresaId': empresaId })}` },
});

export const enviar = (usuarioId: string, corpo: unknown = {}, empresaId = maquina.empresaId): RequestInit => ({
  ...loginComo(usuarioId, empresaId),
  method: 'POST',
  body: JSON.stringify(corpo),
});
