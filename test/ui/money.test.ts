import { describe, it, expect } from "vitest";
import { parseBRLToCents, formatCents, reaisToCents, centsToReais } from "../../lib/money";
describe("money", () => {
  it("digita como centavos", () => { expect(parseBRLToCents("1234")).toBe(1234); expect(parseBRLToCents("12,5")).toBe(125); });
  it("formata centavos em BRL", () => { expect(formatCents(123456)).toContain("1.234,56"); });

  it("reaisToCents: interpreta reais em pt-BR", () => {
    expect(reaisToCents("215")).toBe(21500);
    expect(reaisToCents("215,00")).toBe(21500);
    expect(reaisToCents("1.234,56")).toBe(123456);
    expect(reaisToCents("1234,5")).toBe(123450);
    expect(reaisToCents("R$ 10,00")).toBe(1000);
    expect(reaisToCents("")).toBe(0);
    expect(reaisToCents("abc")).toBe(0);
  });
  it("centsToReais: formata sem símbolo", () => {
    expect(centsToReais(21500)).toBe("215,00");
    expect(centsToReais(7)).toBe("0,07");
    expect(centsToReais(123456)).toBe("1234,56");
  });
});
