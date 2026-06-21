/** Divide um total em N parcelas inteiras; o resto (centavos) vai pra 1ª parcela. Σ === totalCents. */
export function splitInstallments(totalCents: number, n: number): number[] {
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? remainder : 0));
}
