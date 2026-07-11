// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/cardInvoices", () => ({
  payCardInvoice: vi.fn(async () => ({ ok: true, data: { paidCents: 5000 } })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { InvoicePayButton } from "@/components/InvoicePayButton";
import { payCardInvoice } from "@/lib/actions/cardInvoices";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const ASSETS = [{ id: "acc_1", name: "Corrente" }];

describe("InvoicePayButton", () => {
  it("usa ConfirmDialog próprio (não window.confirm) e paga ao confirmar", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    render(<InvoicePayButton invoiceId="inv_1" totalCents={5000} assetAccounts={ASSETS} />);

    fireEvent.click(screen.getByRole("button", { name: "Pagar fatura" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Pagar fatura" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    await waitFor(() => {
      expect(payCardInvoice).toHaveBeenCalledWith({ invoiceId: "inv_1", fromAccountId: "acc_1" });
    });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("cancelar fecha sem pagar", () => {
    render(<InvoicePayButton invoiceId="inv_1" totalCents={5000} assetAccounts={ASSETS} />);
    fireEvent.click(screen.getByRole("button", { name: "Pagar fatura" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(payCardInvoice).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
});
