/** Conflit entre transactions (interblocage, écriture concurrente) : rien n'a été écrit, on peut refaire. */
function isTransactionConflict(error: unknown): boolean {
  const { code, message } = error as { code?: string; message?: string };
  return code === 'P2034' || /deadlock detected|40P01/.test(message ?? '');
}

/** Rejoue une transaction annulée par un conflit, `attempts` fois au plus. */
export async function retryOnConflict<T>(
  work: () => Promise<T>,
  attempts = 4,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= attempts || !isTransactionConflict(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 50));
    }
  }
}
