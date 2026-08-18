// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { TxList } from "@/components/TxList";
import { valorText } from "../helpers/valorText";

afterEach(() => cleanup());

type Grupos = React.ComponentProps<typeof TxList>["groups"];

function linha(over: Record<string, unknown>) {
  return {
    id: "tx_1",
    date: new Date("2026-08-05T15:00:00Z"),
    description: "Mercado",
    amountCents: 18290,
    type: "EXPENSE",
    status: "CLEARED",
    transferDirection: null,
    account: { name: "Conta Teste" },
    category: { name: "Alimentação", icon: null, color: "#123456" },
    createdBy: { name: "Jean", email: null },
    ...over,
  };
}

const GRUPOS = [
  { day: "2026-08-05", items: [linha({}), linha({ id: "tx_2", description: "Salário", type: "INCOME", amountCents: 540000, category: null })] },
] as unknown as Grupos;

describe("TxList", () => {
  it("renderiza uma tabela com as três colunas do sistema", () => {
    render(<TxList groups={GRUPOS} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Descrição" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Categoria" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Valor" })).toBeInTheDocument();
  });

  it("saída é negativa e entrada é positiva, com sinal explícito", () => {
    render(<TxList groups={GRUPOS} />);
    expect(screen.getByText(valorText("−R$ 182,90"))).toBeInTheDocument();
    expect(screen.getByText(valorText("+R$ 5.400,00"))).toBeInTheDocument();
  });

  it("colapso tabela↔lista: cabeçalho e coluna de categoria só existem a partir de md", () => {
    // jsdom não aplica CSS; o contrato do colapso é a classe que o codifica.
    const { container } = render(<TxList groups={GRUPOS} />);
    expect(container.querySelector("thead")).toHaveClass("max-md:hidden");
    expect(container.querySelector("td[data-col='categoria']")).toHaveClass("hidden", "md:table-cell");
  });

  it("o dia é um cabeçalho de grupo dentro da tabela", () => {
    render(<TxList groups={GRUPOS} />);
    // consulta por texto, não por papel: aria-query mapeia th[scope=rowgroup] de
    // forma inconsistente entre versões, e o que importa aqui é ser <th> do grupo.
    const dia = screen.getByText(/ago/);
    expect(dia.tagName).toBe("TH");
    expect(dia).toHaveAttribute("colspan", "3");
  });

  it("sem lançamentos, mostra o vazio e nenhuma tabela", () => {
    render(<TxList groups={[]} />);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Nenhum lançamento encontrado.")).toBeInTheDocument();
  });
});
