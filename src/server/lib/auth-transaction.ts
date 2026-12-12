import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { db } from "~/server/db";
import type { Transaction } from "~/server/lib/audit";

const transactions = new AsyncLocalStorage<Transaction>();

/**
 * The database client for Better Auth. It remembers the transaction Better Auth is in, so our hooks can
 * save in the same one: a user is never left without their profile.
 */
export const authDb = new Proxy(db, {
  get(target, key) {
    if (key !== "$transaction")
      return Reflect.get(target, key, target) as unknown;
    return <T>(run: (tx: Transaction) => Promise<T>) =>
      target.$transaction((tx) => transactions.run(tx, () => run(tx)));
  },
});

export function getAuthTransaction() {
  const tx = transactions.getStore();
  if (!tx) throw new Error("Not inside a Better Auth transaction");
  return tx;
}
