import { KyselyDB, KyselyTransaction } from './types/kysely.types';
import { Logger } from '@nestjs/common';

type Invalidation = () => void | Promise<void>;
const invalidations = new WeakMap<KyselyTransaction, Invalidation[]>();

// Readers must see the committed change before they can refill the cache.
export async function invalidateAfterCommit(
  trx: KyselyTransaction | undefined,
  invalidate: Invalidation,
) {
  const pending = trx && invalidations.get(trx);
  if (pending) {
    pending.push(invalidate);
    return;
  }
  try {
    await invalidate();
  } catch (err) {
    Logger.warn({ err }, 'Could not invalidate cached data');
  }
}

/*
 * Executes a transaction or a callback using the provided database instance.
 * If an existing transaction is provided, it directly executes the callback with it.
 * Otherwise, it starts a new transaction using the provided database instance and executes the callback within that transaction.
 */
export async function executeTx<T>(
  db: KyselyDB,
  callback: (trx: KyselyTransaction) => Promise<T>,
  existingTrx?: KyselyTransaction,
): Promise<T> {
  if (existingTrx) {
    return await callback(existingTrx); // Execute callback with existing transaction
  }

  const pending: Invalidation[] = [];
  const result = await db.transaction().execute(async (trx) => {
    invalidations.set(trx, pending);
    try {
      return await callback(trx);
    } finally {
      invalidations.delete(trx);
    }
  });
  for (const invalidate of pending) {
    await invalidateAfterCommit(undefined, invalidate);
  }
  return result;
}

/*
 * This function returns either an existing transaction if provided,
 * or the normal database instance.
 */
export function dbOrTx(
  db: KyselyDB,
  existingTrx?: KyselyTransaction,
): KyselyDB | KyselyTransaction {
  if (existingTrx) {
    return existingTrx; // Use existing transaction
  } else {
    return db; // Use normal database instance
  }
}
