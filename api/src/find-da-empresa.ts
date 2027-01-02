type ComEmpresa = { empresaId: string };

export function findDaEmpresa<T extends ComEmpresa>(recurso: T | null | undefined, conta: ComEmpresa): T | null {
  return recurso?.empresaId === conta.empresaId ? recurso : null;
}
