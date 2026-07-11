// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import MaisPage from "@/app/(app)/mais/page";

afterEach(() => cleanup());

const EXPECTED: Array<[string, string]> = [
  ["Espaços", "/mais/espacos"],
  ["Categorias", "/mais/categorias"],
  ["Orçamento", "/mais/orcamento"],
  ["Recorrências", "/mais/recorrencias"],
  ["Caixinhas", "/mais/caixinhas"],
  ["Perfil", "/mais/perfil"],
];

describe("Hub Mais", () => {
  it("renderiza as 6 entradas com os hrefs certos", () => {
    render(<MaisPage />);
    for (const [label, href] of EXPECTED) {
      expect(screen.getByRole("link", { name: new RegExp(label) })).toHaveAttribute("href", href);
    }
  });
});
