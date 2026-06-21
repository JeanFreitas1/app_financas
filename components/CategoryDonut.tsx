"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCents } from "@/lib/money";

interface Row { categoryId: string | null; name: string; color: string | null; totalCents: number }

const FALLBACK = ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6", "#10b981", "#ec4899", "#14b8a6", "#6366f1"];

export function CategoryDonut({ rows }: { rows: Row[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-4 text-center text-sm text-gray-500 shadow-sm">
        Sem gastos neste mês.
      </div>
    );
  }
  const data = rows.map((r, i) => ({ name: r.name, value: r.totalCents, fill: r.color ?? FALLBACK[i % FALLBACK.length] }));
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-gray-800">Gastos por categoria</p>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={40} outerRadius={64}>
              {data.map((d, i) => <Cell key={i} fill={d.fill} />)}
            </Pie>
            <Tooltip formatter={(v) => formatCents(Number(v))} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 space-y-1">
        {rows.slice(0, 5).map((r, i) => (
          <li key={r.categoryId ?? `none-${i}`} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.color ?? FALLBACK[i % FALLBACK.length] }} />
              {r.name}
            </span>
            <span className="tabular-nums text-gray-600">{formatCents(r.totalCents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
