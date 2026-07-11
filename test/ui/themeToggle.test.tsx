// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ThemeToggle } from "@/components/ThemeToggle";

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
}

beforeEach(() => {
  document.cookie = "theme=; path=/; max-age=0";
  document.documentElement.classList.remove("dark");
  stubMatchMedia(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ThemeToggle", () => {
  it("Escuro: grava cookie e aplica .dark no <html>", () => {
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Escuro" }));
    expect(document.cookie).toContain("theme=dark");
    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByRole("radio", { name: "Escuro" })).toHaveAttribute("aria-checked", "true");
  });

  it("Claro: grava cookie e remove .dark", () => {
    document.documentElement.classList.add("dark");
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Claro" }));
    expect(document.cookie).toContain("theme=light");
    expect(document.documentElement).not.toHaveClass("dark");
  });

  it("Sistema: grava cookie e segue prefers-color-scheme (SO escuro → .dark)", () => {
    stubMatchMedia(true);
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole("radio", { name: "Sistema" }));
    expect(document.cookie).toContain("theme=system");
    expect(document.documentElement).toHaveClass("dark");
  });
});
