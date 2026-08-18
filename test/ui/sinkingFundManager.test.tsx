// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import type { SinkingFundEntry } from "@prisma/client";
import { formatCents } from "@/lib/money";
import { valorText } from "../helpers/valorText";

vi.mock("@/lib/actions/sinkingFunds", () => ({
  createSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  updateSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  deleteSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  contributeSinkingFund: vi.fn(async () => ({ ok: true, data: {} })),
  withdrawSinkingFund: vi.fn(async () => ({
    ok: false,
    error: { code: "ERROR", message: "Saldo insuficiente na caixinha" },
  })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { SinkingFundManager } from "@/components/SinkingFundManager";

afterEach(() => cleanup());

const FUND = {
  id: "f1", workspaceId: "w1", name: "IPVA", targetCents: 120000,
  monthlyContributionCents: 10000, dueDate: null, createdAt: new Date("2026-07-01T15:00:00Z"),
  currentCents: 20000,
};

const ENTRIES: SinkingFundEntry[] = [
  { id: "e1", workspaceId: "w1", fundId: "f1", kind: "AUTO", amountCents: 10000, monthKey: "2026-07", createdAt: new Date("2026-07-08T15:00:00Z") },
  { id: "e2", workspaceId: "w1", fundId: "f1", kind: "CONTRIBUTION", amountCents: 13000, monthKey: null, createdAt: new Date("2026-07-05T15:00:00Z") },
  { id: "e3", workspaceId: "w1", fundId: "f1", kind: "WITHDRAWAL", amountCents: 3000, monthKey: null, createdAt: new Date("2026-07-06T15:00:00Z") },
];

describe("SinkingFundManager", () => {
  it("cria caixinha com os centavos certos a partir dos valores em reais", async () => {
    const { createSinkingFund } = await import("@/lib/actions/sinkingFunds");
    render(<SinkingFundManager funds={[]} entriesByFund={{}} />);
    fireEvent.click(screen.getByRole("button", { name: "+ Nova caixinha" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "IPVA" } });
    fireEvent.change(screen.getByLabelText("Meta (R$)"), { target: { value: "1.200,00" } });
    fireEvent.change(screen.getByLabelText("Contribuição mensal (R$) — 0 pausa"), { target: { value: "100,00" } });
    fireEvent.change(screen.getByLabelText("Já tenho guardado (R$, opcional)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar caixinha" }));
    await waitFor(() => {
      expect(createSinkingFund).toHaveBeenCalledWith({
        name: "IPVA", targetCents: 120000, monthlyContributionCents: 10000,
        dueDate: undefined, initialCents: 5000,
      });
    });
  });

  it("resgate acima do saldo exibe o erro da action em role=alert", async () => {
    const { withdrawSinkingFund } = await import("@/lib/actions/sinkingFunds");
    render(<SinkingFundManager funds={[FUND]} entriesByFund={{ f1: [] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Resgatar" }));
    fireEvent.change(screen.getByLabelText("Valor do resgate"), { target: { value: "999" } });
    fireEvent.click(screen.getByRole("button", { name: "Resgatar" })); // botão de confirmar (o toggle sumiu)
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Saldo insuficiente na caixinha");
    });
    expect(withdrawSinkingFund).toHaveBeenCalledWith({ id: "f1", amountCents: 99900 });
  });

  it("extrato renderiza os 3 kinds com rótulos e datas certas (AUTO mostra o mês de competência)", () => {
    render(<SinkingFundManager funds={[FUND]} entriesByFund={{ f1: ENTRIES }} />);
    fireEvent.click(screen.getByRole("button", { name: "Extrato de IPVA" }));
    expect(screen.getByText("Automática")).toBeInTheDocument();
    expect(screen.getByText("jul/2026")).toBeInTheDocument(); // monthKey, não createdAt
    expect(screen.getByText("Aporte")).toBeInTheDocument();
    expect(screen.getByText("Resgate")).toBeInTheDocument();
    // O <Valor> quebra o dinheiro em spans (símbolo e centavos rebaixados), então
    // getByText de texto corrido não acha mais — o matcher compara o nó .valor inteiro.
    expect(screen.getByText(valorText(`+${formatCents(10000)}`))).toBeInTheDocument();
    expect(screen.getByText(valorText(`−${formatCents(3000)}`))).toBeInTheDocument();
  });
});
