import { requireWorkspace } from "@/lib/workspace";
import { ensureSinkingFundContributions } from "@/lib/sinkingFund/generate";
import { getSinkingFunds, getSinkingFundEntriesByFund } from "@/lib/data/sinkingFunds";
import { SinkingFundManager } from "@/components/SinkingFundManager";

export default async function CaixinhasPage() {
  const ctx = await requireWorkspace();
  await ensureSinkingFundContributions(ctx.workspaceId); // materializa AUTO pendentes no load
  const funds = await getSinkingFunds(ctx.workspaceId);
  const allEntries = await getSinkingFundEntriesByFund(ctx.workspaceId); // 1 transação p/ todos os extratos
  const entriesByFund = Object.fromEntries(funds.map((f) => [f.id, allEntries[f.id] ?? []]));

  return (
    <div className="flex flex-col gap-4 p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Caixinhas</h1>
      <SinkingFundManager funds={funds} entriesByFund={entriesByFund} />
    </div>
  );
}
