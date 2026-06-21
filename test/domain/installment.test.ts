import { describe, it, expect } from "vitest";
import { splitInstallments } from "../../lib/domain/installment";

describe("splitInstallments", () => {
  it("divide igual quando exato", () => {
    expect(splitInstallments(100, 4)).toEqual([25, 25, 25, 25]);
  });
  it("joga o resto na 1ª parcela", () => {
    expect(splitInstallments(1000, 3)).toEqual([334, 333, 333]);
    expect(splitInstallments(101, 4)).toEqual([26, 25, 25, 25]);
  });
  it("n=1 devolve o total inteiro", () => {
    expect(splitInstallments(12345, 1)).toEqual([12345]);
  });
  it("soma das parcelas == total", () => {
    const parts = splitInstallments(99999, 7);
    expect(parts.reduce((s, p) => s + p, 0)).toBe(99999);
    expect(parts).toHaveLength(7);
  });
});
