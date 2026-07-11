// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ConfirmDialog } from "@/components/ConfirmDialog";

afterEach(() => cleanup());

describe("ConfirmDialog", () => {
  it("não renderiza fechado; confirma e cancela", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog open={false} title="Pagar fatura" confirmLabel="Pagar" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    rerender(
      <ConfirmDialog open title="Pagar fatura" description="Confirma?" confirmLabel="Pagar" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.getByRole("alertdialog", { name: "Pagar fatura" })).toBeInTheDocument();
    expect(screen.getByText("Confirma?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pagar" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
