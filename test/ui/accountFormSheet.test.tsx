// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/accounts", () => ({
  createAccount: vi.fn(async () => ({ ok: true, data: {} })),
  updateAccount: vi.fn(async () => ({ ok: true, data: {} })),
  archiveAccount: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { AccountFormSheet } from "@/components/AccountFormSheet";

afterEach(() => cleanup());

describe("AccountFormSheet — cartão", () => {
  it("inputs de fechamento/vencimento têm step=1 (browser não aceita decimal)", () => {
    render(<AccountFormSheet open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "CREDIT_CARD" } });
    expect(screen.getByLabelText("Dia de fechamento")).toHaveAttribute("step", "1");
    expect(screen.getByLabelText("Dia de vencimento")).toHaveAttribute("step", "1");
  });
});
