import { describe, it, expect, vi, beforeEach } from "vitest";
import { seedTwoWorkspaces } from "../helpers/seed";
import { withWorkspace } from "../../lib/tenant";

let WS_A = "";
let WS_B = "";
let USER_A = "";

vi.mock("../../lib/workspace", () => ({
  requireWorkspace: vi.fn(async () => ({ workspaceId: WS_A, role: "OWNER", userId: USER_A })),
})); // NÃO mockar lib/tenant — withWorkspace roda de verdade contra o DB

import {
  createTransfer,
  updateTransfer,
  deleteTransfer,
} from "../../lib/actions/transfers";
import { getAccountsWithBalance } from "../../lib/data/accounts";

beforeEach(async () => {
  const s = await seedTwoWorkspaces();
  WS_A = s.WS_A;
  WS_B = s.WS_B;
  USER_A = s.USER_A;
});

describe("createTransfer — cria 2 pernas com mesmo transferGroupId", () => {
  it("retorna transferGroupId e persiste OUT+IN no DB com status CLEARED", async () => {
    // Criar duas contas em WS_A com openingBalanceCents distintos
    const fromAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Origem", type: "CHECKING", openingBalanceCents: 10000 },
      }),
    );
    const toAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Destino", type: "SAVINGS", openingBalanceCents: 5000 },
      }),
    );

    const result = await createTransfer({
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amountCents: 3000,
      date: "2025-01-10",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected ok");

    const { transferGroupId } = result.data;
    expect(typeof transferGroupId).toBe("string");
    expect(transferGroupId.length).toBeGreaterThan(0);

    // Verificar as 2 pernas no DB
    const legs = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { transferGroupId }, orderBy: { transferDirection: "asc" } }),
    );

    expect(legs).toHaveLength(2);

    const outLeg = legs.find((l) => l.transferDirection === "OUT");
    const inLeg = legs.find((l) => l.transferDirection === "IN");

    expect(outLeg).toBeDefined();
    expect(inLeg).toBeDefined();

    // Perna OUT
    expect(outLeg!.accountId).toBe(fromAcc.id);
    expect(outLeg!.type).toBe("TRANSFER");
    expect(outLeg!.status).toBe("CLEARED");
    expect(outLeg!.amountCents).toBe(3000);
    expect(outLeg!.transferGroupId).toBe(transferGroupId);

    // Perna IN
    expect(inLeg!.accountId).toBe(toAcc.id);
    expect(inLeg!.type).toBe("TRANSFER");
    expect(inLeg!.status).toBe("CLEARED");
    expect(inLeg!.amountCents).toBe(3000);
    expect(inLeg!.transferGroupId).toBe(transferGroupId);
  });
});

describe("createTransfer — efeito no saldo", () => {
  it("após transferência de X cents, origem cai X e destino sobe X", async () => {
    // Saldos iniciais distintos e inambíguos
    const fromAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Origem Saldo", type: "CHECKING", openingBalanceCents: 20000 },
      }),
    );
    const toAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Destino Saldo", type: "SAVINGS", openingBalanceCents: 8000 },
      }),
    );

    const transferAmount = 4500;

    const result = await createTransfer({
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amountCents: transferAmount,
      date: "2025-01-15",
    });

    expect(result.ok).toBe(true);

    // Verificar saldos via getAccountsWithBalance
    const accounts = await getAccountsWithBalance(WS_A);
    const fromBalance = accounts.find((a) => a.id === fromAcc.id);
    const toBalance = accounts.find((a) => a.id === toAcc.id);

    expect(fromBalance).toBeDefined();
    expect(toBalance).toBeDefined();

    // Origem: 20000 - 4500 = 15500
    expect(fromBalance!.balanceCents).toBe(20000 - transferAmount);
    // Destino: 8000 + 4500 = 12500
    expect(toBalance!.balanceCents).toBe(8000 + transferAmount);
  });
});

describe("createTransfer — conta arquivada → rejeita", () => {
  it("retorna ok:false ao tentar transferir de/para conta arquivada", async () => {
    const fromAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Conta Ativa", type: "CHECKING", openingBalanceCents: 10000 },
      }),
    );
    const archivedAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Conta Arquivada", type: "SAVINGS", archived: true, openingBalanceCents: 0 },
      }),
    );

    const result = await createTransfer({
      fromAccountId: fromAcc.id,
      toAccountId: archivedAcc.id,
      amountCents: 1000,
      date: "2025-01-10",
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.error.message).toMatch(/Conta arquivada/);
  });
});

describe("deleteTransfer — remove as 2 pernas", () => {
  it("após deleteTransfer, zero transações restam para o transferGroupId", async () => {
    const fromAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "De", type: "CHECKING", openingBalanceCents: 10000 },
      }),
    );
    const toAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Para", type: "SAVINGS", openingBalanceCents: 2000 },
      }),
    );

    const createResult = await createTransfer({
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amountCents: 500,
      date: "2025-02-01",
    });

    expect(createResult.ok).toBe(true);
    if (!createResult.ok) throw new Error("Expected ok on create");
    const { transferGroupId } = createResult.data;

    // Confirmar que há 2 pernas antes do delete
    const legsBeforeDelete = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { transferGroupId } }),
    );
    expect(legsBeforeDelete).toHaveLength(2);

    // Deletar a transferência
    const deleteResult = await deleteTransfer({ transferGroupId });
    expect(deleteResult.ok).toBe(true);

    // Confirmar que zero transações restam
    const legsAfterDelete = await withWorkspace(WS_A, (db) =>
      db.transaction.findMany({ where: { transferGroupId } }),
    );
    expect(legsAfterDelete).toHaveLength(0);
  });
});

describe("createTransfer — conta de outro espaço (WS_B) → erro", () => {
  it("retorna ok:false ao referenciar conta que pertence a WS_B", async () => {
    // Conta legítima em WS_A
    const fromAcc = await withWorkspace(WS_A, (db) =>
      db.account.create({
        data: { name: "Conta WS_A", type: "CHECKING", openingBalanceCents: 5000 },
      }),
    );

    // Conta em WS_B (outro espaço) — para a rejeição ser não-vácua
    const wsBAccount = await withWorkspace(WS_B, (db) =>
      db.account.create({
        data: { name: "Conta WS_B", type: "CHECKING", openingBalanceCents: 3000 },
      }),
    );

    // Tentativa de transferência em WS_A para conta de WS_B
    const result = await createTransfer({
      fromAccountId: fromAcc.id,
      toAccountId: wsBAccount.id,
      amountCents: 1000,
      date: "2025-01-10",
    });

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected failure");
    expect(result.error.message).toMatch(/Conta não pertence ao espaço/);
  });
});
