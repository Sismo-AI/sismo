import { createAcessoSimulado } from './create-acesso-simulado.ts';
import { CENARIOS, CONTAS, createClienteSimulado, type Cenario } from './create-cliente-simulado.ts';

const getCenario = (): Cenario => {
  const pedido = new URLSearchParams(location.search).get('cenario');
  return CENARIOS.find((cenario) => cenario === pedido) ?? 'normal';
};

export function createServicosSimulados() {
  const acesso = createAcessoSimulado(CONTAS.map(({ email }) => email));
  return { acesso, api: createClienteSimulado(acesso.getToken, getCenario) };
}
