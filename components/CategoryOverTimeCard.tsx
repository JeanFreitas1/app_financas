"use client";

import { useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import type { CategoryMonthPoint } from "@/lib/data/budgets";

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
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-800">Categoria no tempo</p>
        {categories.length > 0 && (
          <select
            aria-label="Categoria"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="rounded-lg border border-gray-300 px-2 py-1 text-xs"
          >
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
      {data.length === 0 ? (
        <p className="text-sm text-gray-500">Sem gastos no período.</p>
      ) : (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data}>
            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(value) => `R$ ${Number(value).toFixed(2)}`} />
            <Bar dataKey="valor" fill="#3b82f6" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
