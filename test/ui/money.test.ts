import { describe, it, expect } from "vitest";
import { parseBRLToCents, formatCents } from "../../lib/money";
describe("money", () => {
  it("digita como centavos", () => { expect(parseBRLToCents("1234")).toBe(1234); expect(parseBRLToCents("12,5")).toBe(125); });
  it("formata centavos em BRL", () => { expect(formatCents(123456)).toContain("1.234,56"); });
});
