// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QuickAddProvider, useQuickAdd } from "@/components/QuickAddContext";
import { QuickAddButton } from "@/components/QuickAddButton";

afterEach(() => cleanup());

function Sonda() {
  const { open } = useQuickAdd();
  return <span data-testid="estado">{open ? "aberto" : "fechado"}</span>;
}

function montar() {
  return render(
    <QuickAddProvider>
      <QuickAddButton />
      <input aria-label="campo" />
      <Sonda />
    </QuickAddProvider>,
  );
}

describe("QuickAddButton", () => {
  it("o clique abre o quick-add", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: /Novo lançamento/ }));
    expect(screen.getByTestId("estado")).toHaveTextContent("aberto");
  });

  it("a tecla N abre o quick-add", () => {
    montar();
    fireEvent.keyDown(window, { key: "n" });
    expect(screen.getByTestId("estado")).toHaveTextContent("aberto");
  });

  it("N digitado dentro de um campo não abre nada", () => {
    montar();
    const campo = screen.getByLabelText("campo");
    campo.focus();
    fireEvent.keyDown(campo, { key: "n" });
    expect(screen.getByTestId("estado")).toHaveTextContent("fechado");
  });
});
