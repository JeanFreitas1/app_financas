import Link from "next/link";
import { listWorkspaces, createWorkspace } from "@/lib/actions/workspaces";
import { listMembers, inviteToWorkspace, listInvites } from "@/lib/actions/members";

export default async function Espacos() {
  const spaces = await listWorkspaces();
  const members = await listMembers();
  const invites = await listInvites();
  return (
    <div className="space-y-6">
      <section>
        <h2 className="font-semibold mb-2">Espaços</h2>
        <ul className="text-sm">{spaces.map((s) => <li key={s.id}>{s.name} — {s.role}</li>)}</ul>
        <form action={async (fd: FormData) => { "use server"; await createWorkspace(String(fd.get("name")), "OTHER"); }} className="mt-2 flex gap-2">
          <input name="name" placeholder="Novo espaço" className="rounded border px-2 py-1 text-sm" required />
          <button className="rounded border px-3 text-sm">criar</button>
        </form>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Membros</h2>
        <ul className="text-sm">{members.map((m) => <li key={m.userId}>{m.email} — {m.role}</li>)}</ul>
        <form action={async (fd: FormData) => { "use server"; await inviteToWorkspace(String(fd.get("email"))); }} className="mt-2 flex gap-2">
          <input name="email" type="email" placeholder="email@convidado" className="rounded border px-2 py-1 text-sm" required />
          <button className="rounded border px-3 text-sm">convidar</button>
        </form>
      </section>
      <section>
        <h2 className="font-semibold mb-2">Configurações</h2>
        <div className="flex flex-col gap-1">
          <Link href="/mais/categorias" className="text-sm text-blue-600 underline">
            Gerenciar categorias
          </Link>
          <Link href="/mais/recorrencias" className="text-sm text-blue-600 underline">
            Recorrências
          </Link>
          <Link href="/mais/orcamento" className="text-sm text-blue-600 underline">
            Orçamento
          </Link>
          <Link href="/mais/caixinhas" className="text-sm text-blue-600 underline">
            Caixinhas
          </Link>
        </div>
      </section>

      <section>
        <h2 className="font-semibold mb-2">Convites pendentes</h2>
        <ul className="text-sm space-y-1">
          {invites.map((i) => (
            <li key={i.id} className="break-all">
              {i.email} → <code>/invite/{i.token}</code>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
