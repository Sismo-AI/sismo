import type { RegistroEntrega, RepositorioEntregas } from './tipos.ts';

export function createRepositorioEntregasEmMemoria(): RepositorioEntregas {
  const registros = new Map<string, RegistroEntrega>();
  return {
    async findPorIdentificador(identificadorPagamento: string): Promise<RegistroEntrega | null> {
      const encontrado = registros.get(identificadorPagamento);
      return encontrado ? { ...encontrado } : null;
    },
    async saveEntrega(registro: RegistroEntrega): Promise<void> {
      registros.set(registro.identificadorPagamento, { ...registro });
    },
  };
}
