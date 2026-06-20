import type { TxType, TxStatus, TransferDirection } from "@prisma/client";

export type BalanceTx = { type: TxType; transferDirection: TransferDirection | null; amountCents: number; status: TxStatus };

export function accountBalance(openingBalanceCents: number, txs: BalanceTx[]): number {
  let total = openingBalanceCents;
  for (const t of txs) {
    if (t.status !== "CLEARED") continue;
    if (t.type === "INCOME") total += t.amountCents;
    else if (t.type === "EXPENSE") total -= t.amountCents;
    else if (t.type === "TRANSFER") {
      if (t.transferDirection === "IN") total += t.amountCents;
      else if (t.transferDirection === "OUT") total -= t.amountCents;
      // transferDirection null/unknown: not a valid transfer leg — ignored (never silently subtract)
    }
  }
  return total;
}
