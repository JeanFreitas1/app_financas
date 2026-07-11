"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface Point { month: string; balanceCents: number }

const MONTH_LABEL = (m: string) => {
  const [, mm] = m.split("-");
  return ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mm) - 1];
};

export function ProjectionChart({ points }: { points: Point[] }) {
  const data = points.map((p) => ({ label: MONTH_LABEL(p.month), reais: p.balanceCents / 100 }));
  return (
    <div className="h-48 w-full rounded-xl border border-border bg-card p-3 shadow-sm">
      <p className="mb-2 text-sm font-semibold text-foreground">Projeção (12 meses)</p>
      <ResponsiveContainer width="100%" height="80%">
        <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} interval={1} stroke="var(--border)" />
          <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={48} stroke="var(--border)" />
          <Tooltip
            formatter={(v) => `R$ ${Number(v).toFixed(2)}`}
            contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.5rem", color: "var(--foreground)" }}
            itemStyle={{ color: "var(--foreground)" }}
          />
          <Area type="monotone" dataKey="reais" stroke="#2563eb" fill="#bfdbfe" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
