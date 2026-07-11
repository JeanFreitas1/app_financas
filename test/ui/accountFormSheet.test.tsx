// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, within, waitFor } from "@testing-library/react";

vi.mock("@/lib/actions/accounts", () => ({
  createAccount: vi.fn(async () => ({ ok: true, data: {} })),
  updateAccount: vi.fn(async () => ({ ok: true, data: {} })),
  archiveAccount: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { AccountFormSheet, ArchiveButton } from "@/components/AccountFormSheet";
import { archiveAccount } from "@/lib/actions/accounts";

afterEach(() => cleanup());

describe("AccountFormSheet — cartão", () => {
  it("inputs de fechamento/vencimento têm step=1 (browser não aceita decimal)", () => {
    render(<AccountFormSheet open onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "CREDIT_CARD" } });
    expect(screen.getByLabelText("Dia de fechamento")).toHaveAttribute("step", "1");
    expect(screen.getByLabelText("Dia de vencimento")).toHaveAttribute("step", "1");
  });
});

describe("ArchiveButton", () => {
  beforeEach(() => {
    vi.mocked(archiveAccount).mockClear();
  });

  it("abre ConfirmDialog próprio (não window.confirm); cancelar não arquiva", () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    render(<ArchiveButton id="acc_1" onRefresh={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "Arquivar" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Arquivar conta" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(archiveAccount).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("confirmar no dialog arquiva e chama onRefresh", async () => {
    const onRefresh = vi.fn();
    render(<ArchiveButton id="acc_1" onRefresh={onRefresh} />);

    fireEvent.click(screen.getByRole("button", { name: "Arquivar" }));
    const dialog = screen.getByRole("alertdialog", { name: "Arquivar conta" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Arquivar" }));

    await waitFor(() => expect(archiveAccount).toHaveBeenCalledWith({ id: "acc_1" }));
    expect(onRefresh).toHaveBeenCalled();
  });
});
