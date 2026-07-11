import { auth } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LogoutButton } from "@/components/LogoutButton";
import pkg from "@/package.json";

export default async function PerfilPage() {
  const session = await auth();
  const user = session?.user;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-foreground">Perfil</h1>

      <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        {user?.image ? (
          // avatar do Google (domínio externo, 56px) — next/image não paga o custo aqui
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full" />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-xl font-bold text-muted-foreground">
            {(user?.name ?? user?.email ?? "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-foreground">{user?.name ?? "—"}</p>
          <p className="truncate text-sm text-muted-foreground">{user?.email ?? ""}</p>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <h2 className="mb-2 text-sm font-semibold text-foreground">Tema</h2>
        <ThemeToggle />
      </section>

      <LogoutButton />

      <p className="text-center text-xs text-muted-foreground">App Finanças v{pkg.version}</p>
    </div>
  );
}
