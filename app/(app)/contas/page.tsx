import { requireWorkspace } from "@/lib/workspace";

export default async function ContasPage() {
  await requireWorkspace();
  return (
    <div>
      <h1 className="text-xl font-semibold">Contas</h1>
      <p className="mt-2 text-gray-500">Em breve (Fase 1 — C6).</p>
    </div>
  );
}
