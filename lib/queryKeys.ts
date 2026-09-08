// lib/queryKeys.ts
export const qk = {
  accounts: (ws: string) => ["accounts", ws] as const,
  transactions: (ws: string, f?: unknown) => ["transactions", ws, f ?? null] as const,
  balance: (ws: string) => ["balance", ws] as const,
};
