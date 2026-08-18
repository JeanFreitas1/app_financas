import { createWorkspace } from "@/lib/actions/workspaces";
import { AuthShell } from "@/components/AuthShell";

export default function Onboarding() {
  return (
    <AuthShell titulo="Crie seu espaço" descricao="Você ainda não tem um espaço. Um espaço isola contas, lançamentos e orçamento.">
      <form
        action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "PERSONAL"); }}
        className="flex flex-col gap-3"
      >
        <input name="name" defaultValue="Pessoal" aria-label="Nome do espaço" className="field" required />
        <button className="btn btn-primary w-full py-3">Criar espaço</button>
      </form>
    </AuthShell>
  );
}
