export function parseBRLToCents(input: string): number {
  const d = input.replace(/\D/g, "");
  return d ? parseInt(d, 10) : 0;
}

export function formatCents(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

/** Reais (pt-BR: ponto=milhar, vírgula=decimal) → centavos inteiros. "1.234,56" → 123456. */
export function reaisToCents(input: string): number {
  const cleaned = input.trim().replace(/[^\d,.-]/g, "");
  if (!cleaned) return 0;
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (Number.isNaN(value)) return 0;
  return Math.round(value * 100);
}

/** Centavos → reais sem símbolo, p/ preencher inputs editáveis. 21500 → "215,00". */
export function centsToReais(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
