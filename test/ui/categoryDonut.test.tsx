// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import { CategoryDonut } from "@/components/CategoryDonut";

beforeEach(() => push.mockClear());
afterEach(() => cleanup());

const ROWS = [
  { categoryId: "cat_1", name: "Mercado", color: null, totalCents: 5000 },
  { categoryId: null, name: "Sem categoria", color: null, totalCents: 1000 },
];

describe("CategoryDonut — drill-down", () => {
  it("tap na linha do ranking navega pro extrato filtrado (status=ALL)", () => {
    render(<CategoryDonut rows={ROWS} />);
    fireEvent.click(screen.getByRole("button", { name: /Mercado/ }));
    expect(push).toHaveBeenCalledWith("/lancamentos?categoryId=cat_1&status=ALL");
  });

  it("'Sem categoria' não navega (extrato não tem esse filtro)", () => {
    render(<CategoryDonut rows={ROWS} />);
    const btn = screen.getByRole("button", { name: /Sem categoria/ });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(push).not.toHaveBeenCalled();
  });
});
