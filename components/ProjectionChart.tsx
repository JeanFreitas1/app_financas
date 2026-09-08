"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatAxisReais, formatCents } from "@/lib/money";

interface Point { month: string; balanceCents: number }

const MONTH_LABEL = (m: string) => {
  const [, mm] = m.split("-");
  return ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mm) - 1];
};

export function ProjectionChart({ points }: { points: Point[] }) {
  const data = points.map((p) => ({ label: MONTH_LABEL(p.month), reais: p.balanceCents / 100 }));
  return (
    <div className="bloco h-52 w-full">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-sm font-semibold text-foreground">Projeção</h3>
        <span className="mlabel">12 meses</span>
      </div>
      <ResponsiveContainer width="100%" height="80%">
        <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} interval={1} stroke="var(--border)" />
          <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={58} stroke="var(--border)" tickFormatter={formatAxisReais} />
          <Tooltip
            formatter={(v) => [formatCents(Math.round(Number(v) * 100)), "Saldo"]}
            contentStyle={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", color: "var(--foreground)" }}
            itemStyle={{ color: "var(--foreground)" }}
          />
          <Area type="monotone" dataKey="reais" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.22} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
