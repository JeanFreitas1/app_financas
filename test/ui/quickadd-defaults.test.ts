import { describe, it, expect } from "vitest";
import { loadDefaults, saveDefaults } from "../../lib/quickadd-defaults";
function fakeStorage(): Storage { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as Storage; }
describe("quickadd defaults", () => {
  it("salva/lê por espaço", () => { const s = fakeStorage(); saveDefaults("ws1", { accountId: "a", categoryId: "c" }, s); expect(loadDefaults("ws1", s)).toEqual({ accountId: "a", categoryId: "c" }); expect(loadDefaults("ws2", s)).toEqual({}); });
});
