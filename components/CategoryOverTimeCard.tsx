"use client";

import { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import type { CategoryMonthPoint } from "@/lib/data/budgets";
import { formatAxisReais, formatCents } from "@/lib/money";

export function CategoryOverTimeCard({ points }: { points: CategoryMonthPoint[] }) {
  const categories = useMemo(() => {
    const totals = new Map<string, { name: string; total: number }>();
    for (const p of points) {
      const cur = totals.get(p.categoryId) ?? { name: p.name, total: 0 };
      cur.total += p.totalCents;
      totals.set(p.categoryId, cur);
    }
    return [...totals.entries()].sort((a, b) => b[1].total - a[1].total).map(([id, v]) => ({ id, name: v.name }));
  }, [points]);

  const [selected, setSelected] = useState<string>(categories[0]?.id ?? "");
  const data = useMemo(
    () => points.filter((p) => p.categoryId === selected).map((p) => ({ month: p.month, valor: p.totalCents / 100 })),
    [points, selected],
  );

  return (
    <div className="bloco">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">Categoria no tempo</h3>
        {categories.length > 0 && (
          <select
            aria-label="Categoria"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="field w-auto text-xs"
          >
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sem gastos no período.</p>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data}>
            <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" />
            <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" width={52} tickFormatter={formatAxisReais} />
            <Tooltip
              formatter={(value) => [formatCents(Math.round(Number(value) * 100)), "Gasto"]}
              contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", color: "var(--foreground)" }}
              itemStyle={{ color: "var(--foreground)" }}
            />
            <Bar dataKey="valor" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
