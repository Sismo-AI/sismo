import axe from 'axe-core';
import { expect, vi } from 'vitest';
import { createAcessoSimulado } from '../src/simulado/create-acesso-simulado.ts';
import { CONTAS, createClienteSimulado, type Cenario } from '../src/simulado/create-cliente-simulado.ts';
import type { ClienteApi } from '../src/tipos.ts';

export function createServicos(cenario: Cenario = 'normal', trocas: Partial<ClienteApi> = {}) {
  const acesso = createAcessoSimulado(CONTAS.map(({ email }) => email));
  return { acesso, api: { ...createClienteSimulado(acesso.getToken, () => cenario), ...trocas } };
}

export function setVisibilidade(estado: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(estado);
  document.dispatchEvent(new Event('visibilitychange'));
}

export async function expectAcessivel(elemento: Element) {
  const { violations } = await axe.run(elemento, { rules: { 'color-contrast': { enabled: false } } });
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
}
