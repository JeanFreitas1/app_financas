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
