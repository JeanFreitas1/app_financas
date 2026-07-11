// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { QuickAddProvider } from "@/components/QuickAddContext";
import { QuickAddSheet } from "@/components/QuickAddSheet";

// ---- mocks ----
vi.mock("@/lib/actions/transactions", () => ({
  createTransaction: vi.fn(async () => ({ ok: true, data: { id: "tx_1" } })),
}));

vi.mock("@/lib/actions/categories", () => ({
  createCategory: vi.fn(async () => ({ ok: true, data: { id: "cat_new", name: "Nova", icon: null, color: null } })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

// ---- helpers ----
const ACCOUNTS = [
  { id: "acc_1", name: "Conta Teste", type: "CHECKING" as const },
  { id: "card_1", name: "Nubank", type: "CREDIT_CARD" as const },
];
const EXPENSE_CATS = [{ id: "cat_1", name: "Alimentação", icon: null, color: null }];
const INCOME_CATS = [{ id: "cat_2", name: "Salário", icon: null, color: null }];
const WS = "ws_test";

function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

// Wrapper that renders the sheet already OPEN by using QuickAddProvider +
// a helper component that calls openQuickAdd() immediately.
function SheetWrapper({ children }: { children?: React.ReactNode }) {
  return (
    <QueryClientProvider client={makeQueryClient()}>
      <QuickAddProvider>
        <OpenSheetTrigger />
        <QuickAddSheet
          workspaceId={WS}
          accounts={ACCOUNTS}
          expenseCategories={EXPENSE_CATS}
          incomeCategories={INCOME_CATS}
        />
        {children}
      </QuickAddProvider>
    </QueryClientProvider>
  );
}

// A small client component that opens the sheet right away (simulates FAB tap)
import { useEffect } from "react";
import { useQuickAdd } from "@/components/QuickAddContext";
function OpenSheetTrigger() {
  const { openQuickAdd } = useQuickAdd();
  useEffect(() => { openQuickAdd(); }, [openQuickAdd]);
  return null;
}

// ---- tests ----
describe("QuickAddSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom provides localStorage; clear it to avoid cross-test bleed
    localStorage.clear();
  });

  // RTL não auto-limpa o DOM aqui (vitest sem globals + setup.ts não registra
  // cleanup); como há 2 testes que montam o sheet, desmonta entre eles.
  afterEach(() => cleanup());

  it("submete com amountCents correto após digitar 1,5,0,0 no numpad", async () => {
    const { createTransaction } = await import("@/lib/actions/transactions");

    render(<SheetWrapper />);

    // Wait for sheet to appear (openQuickAdd runs in useEffect)
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    // Tap numpad digits: 1, 5, 0, 0 → "1500" = R$ 15,00
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    fireEvent.click(screen.getByRole("button", { name: "0" }));

    // There are two "0" buttons (grid has one placeholder blank and two 0s –
    // actually our numpad only has one 0 digit button). Use getAllByRole
    // and click the second occurrence to hit the second "0".
    const zeroButtons = screen.getAllByRole("button", { name: "0" });
    // First 0 click already done; now click again for the second "0" digit
    fireEvent.click(zeroButtons[0]);

    // Despesa type is already selected by default.
    // Select the category chip
    fireEvent.click(screen.getByRole("button", { name: "Alimentação" }));

    // Select the account chip
    fireEvent.click(screen.getByRole("button", { name: "Conta Teste" }));

    // Submit
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledTimes(1);
      expect(createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          amountCents: 1500,
          type: "EXPENSE",
          accountId: "acc_1",
        }),
      );
    });
  });

  it("mostra parcelas só p/ cartão+despesa e envia installments", async () => {
    const { createTransaction } = await import("@/lib/actions/transactions");

    render(<SheetWrapper />);
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    // valor 100,00
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getAllByRole("button", { name: "0" })[0]);

    // sem cartão selecionado, não há seletor de parcelas
    expect(screen.queryByLabelText("Parcelas")).not.toBeInTheDocument();

    // seleciona o cartão → aparece o seletor de parcelas
    fireEvent.click(screen.getByRole("button", { name: "Nubank" }));
    fireEvent.click(screen.getByRole("button", { name: "Alimentação" }));
    const parc = await screen.findByLabelText("Parcelas");
    fireEvent.change(parc, { target: { value: "3" } });

    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "card_1", type: "EXPENSE", installments: 3 }),
      );
    });
  });

  it("'+ nova' abre form inline (sem prompt()) e cria categoria com o type ativo", async () => {
    const { createCategory } = await import("@/lib/actions/categories");
    const promptSpy = vi.spyOn(window, "prompt");

    render(<SheetWrapper />);
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "+ nova" }));
    expect(promptSpy).not.toHaveBeenCalled();

    const input = screen.getByLabelText("Nome da nova categoria");
    fireEvent.change(input, { target: { value: "Pets" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => {
      expect(createCategory).toHaveBeenCalledWith({ name: "Pets", type: "EXPENSE" });
    });
    // form fecha após criar
    expect(screen.queryByLabelText("Nome da nova categoria")).not.toBeInTheDocument();
  });

  it("re-tap em Despesa reseta parcelas para 1", async () => {
    const { createTransaction } = await import("@/lib/actions/transactions");

    render(<SheetWrapper />);
    await waitFor(() => expect(screen.getByText("Salvar")).toBeInTheDocument());

    // valor 100,00
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getAllByRole("button", { name: "0" })[0]);

    fireEvent.click(screen.getByRole("button", { name: "Nubank" }));
    const parc = await screen.findByLabelText("Parcelas");
    fireEvent.change(parc, { target: { value: "3" } });

    fireEvent.click(screen.getByRole("button", { name: "Despesa" })); // re-tap deve zerar parcelas
    fireEvent.click(screen.getByRole("button", { name: "Alimentação" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    await waitFor(() => {
      expect(createTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "card_1", type: "EXPENSE", installments: 1 }),
      );
    });
  });
});
