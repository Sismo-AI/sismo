import { createApp } from '../src/create-app.ts';
import type { Conta, Dependencias, Leitura, Maquina, MaquinaCadastrada, Registro } from '../src/tipos.ts';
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

export const exemplo: Leitura = readContrato('exemplos/leitura/valido-normalizada.json');

export function createDependencias(mudancas: Partial<Dependencias> = {}) {
  const registros: Registro[] = [];
  const pedidos: Maquina[] = [];
  const contas = structuredClone(CONTAS);
  const dependencias: Dependencias = {
    verifyToken,
    contas: {
      getConta: async ({ empresaId, usuarioId }) =>
        contas.find((conta) => conta.empresaId === empresaId && conta.usuarioId === usuarioId) ?? null,
    },
    sensor: {
      readLeitura: async (pedido) => {
        pedidos.push(pedido);
        return { ...exemplo, ...pedido };
      },
    },
    maquinas: MAQUINAS,
    origemDaTela: ORIGEM,
    prazoServicoMs: 1000,
    writeRegistro: (registro) => registros.push(registro),
    ...mudancas,
  };
  return { dependencias, app: createApp(dependencias), contas, registros, pedidos };
}

export const loginComo = (usuarioId: string, empresaId = maquina.empresaId) => ({
  headers: { Authorization: `Bearer ${createToken({ sub: usuarioId, 'custom:empresaId': empresaId })}` },
});
