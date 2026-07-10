import { requireWorkspace } from "@/lib/workspace";
import { ensureSinkingFundContributions } from "@/lib/sinkingFund/generate";
import { getSinkingFunds, getSinkingFundEntries } from "@/lib/data/sinkingFunds";
import { SinkingFundManager } from "@/components/SinkingFundManager";

export default async function CaixinhasPage() {
  const ctx = await requireWorkspace();
  await ensureSinkingFundContributions(ctx.workspaceId); // materializa AUTO pendentes no load
  const funds = await getSinkingFunds(ctx.workspaceId);
  const entriesByFund = Object.fromEntries(
    await Promise.all(
      funds.map(async (f) => [f.id, await getSinkingFundEntries(ctx.workspaceId, f.id)] as const),
    ),
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-gray-900">Caixinhas</h1>
      <SinkingFundManager funds={funds} entriesByFund={entriesByFund} />
    </div>
  );
}
