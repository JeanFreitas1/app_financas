import type { TxType, TxStatus, TransferDirection } from "@prisma/client";

export type BalanceTx = { type: TxType; transferDirection: TransferDirection | null; amountCents: number; status: TxStatus };

export function accountBalance(openingBalanceCents: number, txs: BalanceTx[]): number {
  let total = openingBalanceCents;
  for (const t of txs) {
    if (t.status !== "CLEARED") continue;
    if (t.type === "INCOME") total += t.amountCents;
    else if (t.type === "EXPENSE") total -= t.amountCents;
    else if (t.type === "TRANSFER") total += t.transferDirection === "IN" ? t.amountCents : -t.amountCents;
  }
  return total;
}
