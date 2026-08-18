// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Valor } from "@/components/Valor";
import { formatCents } from "@/lib/money";
import { valorText } from "../helpers/valorText";

afterEach(() => cleanup());

const semEspaco = (s: string) => s.replace(/[\s ]/g, "");

describe("Valor", () => {
  it("sinal 'sempre': positivo ganha + e negativo ganha o menos real (U+2212)", () => {
    const { container, rerender } = render(<Valor cents={540000} sinal="sempre" />);
    expect(container.querySelector(".valor")!.textContent!.startsWith("+")).toBe(true);
    rerender(<Valor cents={-111960} sinal="sempre" />);
    expect(container.querySelector(".valor")!.textContent!.startsWith("−")).toBe(true);
    expect(container.querySelector(".valor")!.textContent).not.toContain("-"); // hífen, não
  });

  it("sinal 'auto' (default): negativo mostra menos, positivo não mostra nada", () => {
    const { container, rerender } = render(<Valor cents={615000} />);
    expect(semEspaco(container.querySelector(".valor")!.textContent!)).toBe(semEspaco(formatCents(615000)));
    rerender(<Valor cents={-615000} />);
    expect(container.querySelector(".valor")!.textContent!.startsWith("−")).toBe(true);
  });

  it("sinal 'nunca': nem + nem −", () => {
    const { container } = render(<Valor cents={-5000} sinal="nunca" />);
    const txt = container.querySelector(".valor")!.textContent!;
    expect(txt.startsWith("+")).toBe(false);
    expect(txt.startsWith("−")).toBe(false);
  });

  it("rebaixa símbolo e centavos em elementos próprios", () => {
    const { container } = render(<Valor cents={428015} variante="hero" />);
    expect(container.querySelector(".valor .sym")!.textContent).toBe("R$");
    expect(container.querySelector(".valor .cts")!.textContent).toBe(",15");
  });

  it("tom 'auto' aplica a classe semântica pelo sinal; 'neutro' (default) não aplica nenhuma", () => {
    const { container, rerender } = render(<Valor cents={100} tom="auto" />);
    expect(container.querySelector(".valor")).toHaveClass("text-positive");
    rerender(<Valor cents={-100} tom="auto" />);
    expect(container.querySelector(".valor")).toHaveClass("text-negative");
    rerender(<Valor cents={-100} />);
    expect(container.querySelector(".valor")).not.toHaveClass("text-negative");
  });

  it("a variante 'tab' usa mono (coluna de valores reta no extrato)", () => {
    const { container } = render(<Valor cents={100} variante="tab" />);
    expect(container.querySelector(".valor")).toHaveClass("font-mono");
  });

  it("preserva formatCents: os dígitos renderizados são os mesmos, ignorando espaços", () => {
    const { container } = render(<Valor cents={-123456} sinal="sempre" />);
    const txt = container.querySelector(".valor")!.textContent!;
    expect(semEspaco(txt)).toBe("−" + semEspaco(formatCents(123456)));
  });

  it("valorText casa o texto mesmo com o valor quebrado em spans", () => {
    render(<Valor cents={10000} sinal="sempre" />);
    expect(screen.getByText(valorText("+R$ 100,00"))).toBeInTheDocument();
  });
});
