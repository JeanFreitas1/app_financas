// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("../../lib/actions/recurring", () => ({ confirmPending: vi.fn(async () => ({ ok: true, data: {} })) }));

import { ConfirmBanner } from "../../components/ConfirmBanner";

const base = { id: "t1", date: new Date(), description: "Luz", accountName: "Conta", type: "EXPENSE" as const, transferDirection: null, amountCents: 18000, isEstimate: true };

describe("ConfirmBanner", () => {
  it("não renderiza nada quando não há itens", () => {
    const { container } = render(<ConfirmBanner items={[]} workspaceId="ws" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("mostra a contagem de itens a confirmar", () => {
    render(<ConfirmBanner items={[base]} workspaceId="ws" />);
    expect(screen.getByText(/A confirmar/)).toBeInTheDocument();
    expect(screen.getByText(/Luz/)).toBeInTheDocument();
  });
});
