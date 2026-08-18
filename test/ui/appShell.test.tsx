// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("@/lib/actions/workspaces", () => ({ switchWorkspace: vi.fn(async () => {}) }));

import { QuickAddProvider } from "@/components/QuickAddContext";
import { AppShell } from "@/components/AppShell";

afterEach(() => cleanup());

const SPACES = [{ id: "ws_a", name: "Pessoal", kind: "PERSONAL" as const }];

function montar() {
  return render(
    <QuickAddProvider>
      <AppShell spaces={SPACES} activeId="ws_a"><p>conteúdo</p></AppShell>
    </QuickAddProvider>,
  );
}

describe("AppShell", () => {
  // jsdom não avalia media query, e a responsividade aqui é CSS puro (sem JS medindo
  // viewport, de propósito: JS custaria flash de hidratação). O contrato de breakpoint
  // é asseverado na classe que o codifica.
  it("a sidebar existe e só aparece a partir de lg", () => {
    montar();
    const sidebar = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(sidebar).toHaveClass("hidden");
    expect(sidebar).toHaveClass("lg:flex");
  });

  it("a BottomNav existe e some a partir de lg", () => {
    montar();
    expect(screen.getByRole("navigation", { name: "Navegação rápida" })).toHaveClass("lg:hidden");
  });

  it("o conteúdo é limitado em largura e centralizado", () => {
    montar();
    const main = screen.getByRole("main");
    expect(main).toHaveClass("mx-auto", "max-w-[1280px]");
    expect(main).toHaveTextContent("conteúdo");
  });

  it("a sidebar lista os 9 destinos e marca o ativo", () => {
    montar();
    const sidebar = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(sidebar.querySelectorAll("a")).toHaveLength(9);
    expect(screen.getAllByRole("link", { name: /Painel/ })[0]).toHaveAttribute("aria-current", "page");
  });
});
