import type { TxType, TxStatus, TransferDirection } from "@prisma/client";

export type BalanceTx = { type: TxType; transferDirection: TransferDirection | null; amountCents: number; status: TxStatus };

/** Valor com sinal (sem olhar status): +INCOME, −EXPENSE, IN/OUT da TRANSFER, 0 se indefinido. */
export function signedAmountCents(t: { type: TxType; transferDirection: TransferDirection | null; amountCents: number }): number {
  if (t.type === "INCOME") return t.amountCents;
  if (t.type === "EXPENSE") return -t.amountCents;
  if (t.type === "TRANSFER") {
    if (t.transferDirection === "IN") return t.amountCents;
    if (t.transferDirection === "OUT") return -t.amountCents;
  }
  return 0; // transferDirection null/desconhecido: não é leg válida — nunca subtrai silenciosamente
}

export function accountBalance(openingBalanceCents: number, txs: BalanceTx[]): number {
  let total = openingBalanceCents;
  for (const t of txs) {
    if (t.status !== "CLEARED") continue;
    total += signedAmountCents(t);
  }
  return total;
}
