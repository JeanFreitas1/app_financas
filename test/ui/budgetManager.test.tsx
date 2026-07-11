// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/budgets", () => ({
  setCategoryBudget: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { BudgetManager } from "@/components/BudgetManager";

afterEach(() => cleanup());

const ROWS = [
  { categoryId: "c1", name: "Mercado", icon: null, color: null, orcadoCents: 0, realizadoCents: 3000, projetadoCents: 3000 },
];

describe("BudgetManager", () => {
  it("envia setCategoryBudget com os centavos do valor digitado em reais", async () => {
    const { setCategoryBudget } = await import("@/lib/actions/budgets");
    render(<BudgetManager rows={ROWS} />);
    fireEvent.change(screen.getByLabelText("Orçamento de Mercado"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(setCategoryBudget).toHaveBeenCalledWith({ categoryId: "c1", monthlyBudgetCents: 50000 });
    });
  });

  it("erro renderiza FORA do <ul> e com aria-live", async () => {
    const { setCategoryBudget } = await import("@/lib/actions/budgets");
    vi.mocked(setCategoryBudget).mockResolvedValueOnce({
      ok: false,
      error: { code: "ERROR", message: "Falha ao salvar" },
    });
    render(<BudgetManager rows={ROWS} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Falha ao salvar");
    expect(alert.closest("ul")).toBeNull();
    expect(alert).toHaveAttribute("aria-live", "assertive");
  });
});
