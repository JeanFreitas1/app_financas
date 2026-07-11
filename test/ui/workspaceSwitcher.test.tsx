// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/lib/actions/workspaces", () => ({
  switchWorkspace: vi.fn(async () => {}),
}));

import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";
import { switchWorkspace } from "@/lib/actions/workspaces";

afterEach(() => cleanup());

const SPACES = [
  { id: "ws_a", name: "Pessoal", kind: "PERSONAL" as const },
  { id: "ws_b", name: "Loja", kind: "BUSINESS" as const },
];

describe("WorkspaceSwitcher", () => {
  it("abre o popover, marca o ativo e troca de espaço pela MESMA action", async () => {
    render(<WorkspaceSwitcher spaces={SPACES} activeId="ws_a" />);

    fireEvent.click(screen.getByRole("button", { name: /Pessoal/ }));
    const options = screen.getAllByRole("button", { name: /Pessoal|Loja/ });
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText("ativo")).toBeInTheDocument(); // check no ativo

    fireEvent.click(screen.getByRole("button", { name: /Loja/ }));
    expect(switchWorkspace).toHaveBeenCalledWith("ws_b");
  });

  it("tem entrada 'Gerenciar espaços' apontando pra /mais/espacos e fecha no Esc", () => {
    render(<WorkspaceSwitcher spaces={SPACES} activeId="ws_a" />);
    fireEvent.click(screen.getByRole("button", { name: /Pessoal/ }));

    const manage = screen.getByRole("link", { name: "Gerenciar espaços" });
    expect(manage).toHaveAttribute("href", "/mais/espacos");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("link", { name: "Gerenciar espaços" })).not.toBeInTheDocument();
  });
});
