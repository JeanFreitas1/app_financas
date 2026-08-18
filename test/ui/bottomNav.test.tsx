// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const pathname = { atual: "/dashboard" };
vi.mock("next/navigation", () => ({ usePathname: () => pathname.atual }));

import { QuickAddProvider } from "@/components/QuickAddContext";
import { BottomNav } from "@/components/BottomNav";

afterEach(() => cleanup());

function montar(rota: string) {
  pathname.atual = rota;
  return render(<QuickAddProvider><BottomNav /></QuickAddProvider>);
}

describe("BottomNav", () => {
  it("marca o destino ativo pela rota, inclusive em sub-rota", () => {
    montar("/contas/acc_1");
    expect(screen.getByRole("link", { name: "Contas" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Início" })).not.toHaveAttribute("aria-current");
  });

  it("/mais/perfil mantém 'Mais' ativo", () => {
    montar("/mais/perfil");
    expect(screen.getByRole("link", { name: "Mais" })).toHaveAttribute("aria-current", "page");
  });

  it("some a partir de lg — o contrato de breakpoint é a classe (jsdom não aplica CSS)", () => {
    montar("/dashboard");
    expect(screen.getByRole("navigation", { name: "Navegação rápida" })).toHaveClass("lg:hidden");
  });
});
