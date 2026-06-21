export function PlaceholderCard({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-4 text-center shadow-sm">
      <p className="text-sm font-semibold text-gray-500">{title}</p>
      <p className="mt-1 text-xs text-gray-400">⌛ disponível na {phase}</p>
    </div>
  );
}
