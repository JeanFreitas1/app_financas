-- CreateEnum
CREATE TYPE "SinkingFundEntryKind" AS ENUM ('AUTO', 'CONTRIBUTION', 'WITHDRAWAL');

-- AlterTable: createdAt (âncora do 1º mês da automática) + drop currentCents (ledger é a fonte de verdade)
ALTER TABLE "SinkingFund" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "SinkingFund" DROP COLUMN "currentCents";

-- CreateTable
CREATE TABLE "SinkingFundEntry" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "kind" "SinkingFundEntryKind" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "monthKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SinkingFundEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (unique (fundId, monthKey) já serve de index prefixado em fundId)
CREATE UNIQUE INDEX "SinkingFundEntry_fundId_monthKey_key" ON "SinkingFundEntry"("fundId", "monthKey");
CREATE INDEX "SinkingFundEntry_workspaceId_idx" ON "SinkingFundEntry"("workspaceId");

-- AddForeignKey
ALTER TABLE "SinkingFundEntry" ADD CONSTRAINT "SinkingFundEntry_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "SinkingFund"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SinkingFundEntry" ADD CONSTRAINT "SinkingFundEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS (mesmo padrão/função da migration enable_rls da Fase 0; app_user é dono → sem GRANT)
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY['SinkingFundEntry'];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', tbl);
    EXECUTE format($f$
      CREATE POLICY tenant_isolation ON %I
        FOR ALL
        USING ("workspaceId" = app_current_workspace_id())
        WITH CHECK ("workspaceId" = app_current_workspace_id())
    $f$, tbl);
  END LOOP;
END $$;
