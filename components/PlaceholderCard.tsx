export function PlaceholderCard({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted p-4 text-center shadow-sm">
      <p className="text-sm font-semibold text-muted-foreground">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">⌛ disponível na {phase}</p>
    </div>
  );
}
