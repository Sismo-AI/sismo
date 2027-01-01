export async function withPrazo<T>(operacao: Promise<T>, prazoMs: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, recusar) => {
    relogio = setTimeout(() => recusar(new Error('Prazo esgotado')), prazoMs);
  });
  try {
    return await Promise.race([operacao, prazo]);
  } finally {
    clearTimeout(relogio);
  }
}
