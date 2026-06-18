import { createWorkspace } from "@/lib/actions/workspaces";
export default function Onboarding() {
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "PERSONAL"); }} className="flex flex-col gap-2">
        <p className="text-sm">Você ainda não tem um espaço. Crie um:</p>
        <input name="name" defaultValue="Pessoal" className="rounded border px-2 py-1" required />
        <button className="rounded border px-3 py-2 text-sm">criar espaço</button>
      </form>
    </main>
  );
}
