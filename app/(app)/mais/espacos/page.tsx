import { listWorkspaces, createWorkspace } from "@/lib/actions/workspaces";
import { listMembers, inviteToWorkspace, listInvites } from "@/lib/actions/members";
import { SectionRule } from "@/components/SectionRule";
import { KIND_COR } from "@/components/WorkspaceSwitcher";

export default async function Espacos() {
  const spaces = await listWorkspaces();
  const members = await listMembers();
  const invites = await listInvites();

  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Espaços</h1>

      <section>
        <SectionRule>Seus espaços</SectionRule>
        <ul className="grid gap-3 md:grid-cols-2">
          {spaces.map((s) => (
            <li key={s.id} className="bloco flex items-center gap-2.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: KIND_COR[s.kind] }} />
              <span className="flex-1 truncate text-sm font-medium text-foreground">{s.name}</span>
              <span className="chip">{s.role}</span>
            </li>
          ))}
        </ul>
        <form
          action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "OTHER"); }}
          className="mt-3 flex gap-2"
        >
          <input name="name" placeholder="Novo espaço" aria-label="Nome do novo espaço" className="field flex-1" required />
          <button className="btn btn-primary shrink-0">Criar</button>
        </form>
      </section>

      <section>
        <SectionRule>Membros</SectionRule>
        <ul className="divide-y divide-border">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center justify-between gap-2 py-[var(--row-y)] text-sm">
              <span className="truncate text-foreground">{m.email}</span>
              <span className="chip">{m.role}</span>
            </li>
          ))}
        </ul>
        <form
          action={async (fd: FormData) => { "use server"; await inviteToWorkspace(String(fd.get("email"))); }}
          className="mt-3 flex gap-2"
        >
          <input name="email" type="email" placeholder="email@convidado" aria-label="E-mail do convidado" className="field flex-1" required />
          <button className="btn btn-primary shrink-0">Convidar</button>
        </form>
      </section>

      <section>
        <SectionRule>Convites pendentes</SectionRule>
        {invites.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum convite pendente.</p>
        ) : (
          <ul className="divide-y divide-border">
            {invites.map((i) => (
              <li key={i.id} className="break-all py-[var(--row-y)] text-sm text-muted-foreground">
                {i.email} → <code className="font-mono text-xs">/invite/{i.token}</code>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
