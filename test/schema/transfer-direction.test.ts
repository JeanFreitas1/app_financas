import { describe, it, expect } from "vitest";
import { basePrisma } from "../../lib/prisma";

describe("schema: TransferDirection", () => {
  it("Transaction.transferDirection column exists in information_schema", async () => {
    const rows = await basePrisma.$queryRawUnsafe<{ column_name: string }[]>(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name   = 'Transaction'
          AND column_name  = 'transferDirection'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].column_name).toBe("transferDirection");
  });
});
