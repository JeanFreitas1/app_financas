// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/logout", () => ({ logout: vi.fn(async () => {}) }));

import { LogoutButton } from "@/components/LogoutButton";
import { logout } from "@/lib/actions/logout";
import { clearSwCaches } from "@/lib/client/clearSwCaches";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LogoutButton / clearSwCaches", () => {
  it("clearSwCaches deleta todos os caches (e é no-op sem a API)", async () => {
    await expect(clearSwCaches()).resolves.toBeUndefined(); // jsdom não tem caches → no-op

    const del = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: vi.fn(async () => ["a", "b"]), delete: del });
    await clearSwCaches();
    expect(del).toHaveBeenCalledWith("a");
    expect(del).toHaveBeenCalledWith("b");
  });

  it("Sair limpa os caches ANTES do signOut", async () => {
    const del = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: vi.fn(async () => ["runtime"]), delete: del });

    render(<LogoutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(del).toHaveBeenCalledTimes(1);
    expect(del.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(logout).mock.invocationCallOrder[0]);
  });

  it("faz logout mesmo se a limpeza de caches falhar", async () => {
    vi.mocked(logout).mockClear();
    vi.stubGlobal("caches", {
      keys: vi.fn(async () => {
        throw new Error("quota");
      }),
      delete: vi.fn(),
    });
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(<LogoutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });
});
