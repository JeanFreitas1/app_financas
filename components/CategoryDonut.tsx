"use client";

import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCents } from "@/lib/money";

interface Row { categoryId: string | null; name: string; color: string | null; totalCents: number }

const FALLBACK = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#10b981", "#ec4899", "#14b8a6", "#6366f1"];

function ChevronIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

export function CategoryDonut({ rows }: { rows: Row[] }) {
  const router = useRouter();

  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-center text-sm text-muted-foreground shadow-sm">
        Sem gastos neste mês.
      </div>
    );
  }

  function drill(categoryId: string | null) {
    if (!categoryId) return; // "Sem categoria": o extrato não tem esse filtro (deferido pós-MVP)
    router.push(`/lancamentos?categoryId=${encodeURIComponent(categoryId)}&status=ALL`);
  }

  const data = rows.map((r, i) => ({
    name: r.name,
    value: r.totalCents,
    categoryId: r.categoryId,
    fill: r.color ?? FALLBACK[i % FALLBACK.length],
  }));

  return (
    <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-foreground">Gastos por categoria</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius={40}
              outerRadius={64}
              onClick={(_, index) => drill(data[index]?.categoryId ?? null)}
            >
              {data.map((d, i) => <Cell key={i} fill={d.fill} cursor={d.categoryId ? "pointer" : "default"} />)}
            </Pie>
            <Tooltip
              formatter={(v) => formatCents(Number(v))}
              contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.5rem", color: "var(--foreground)" }}
              itemStyle={{ color: "var(--foreground)" }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1">
        {rows.slice(0, 5).map((r, i) => (
          <li key={r.categoryId ?? `none-${i}`}>
            <button
              type="button"
              onClick={() => drill(r.categoryId)}
              disabled={!r.categoryId}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-xs"
            >
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color ?? FALLBACK[i % FALLBACK.length] }} />
                {r.name}
              </span>
              <span className="flex items-center gap-1">
                <span className="tabular-nums text-muted-foreground">{formatCents(r.totalCents)}</span>
                {r.categoryId && <ChevronIcon />}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
