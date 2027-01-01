export class PrazoEsgotado extends Error {}

export async function withPrazo<T>(chamada: Promise<T>, prazoMs: number): Promise<T> {
  let relogio: NodeJS.Timeout | undefined;
  const prazo = new Promise<never>((_, reject) => {
    relogio = setTimeout(() => reject(new PrazoEsgotado()), prazoMs);
  });
  try {
    return await Promise.race([chamada, prazo]);
  } finally {
    clearTimeout(relogio);
  }
}
