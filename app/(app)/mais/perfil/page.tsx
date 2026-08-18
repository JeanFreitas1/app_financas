import { auth } from "@/lib/auth";
import { ThemeToggle } from "@/components/ThemeToggle";
import { LogoutButton } from "@/components/LogoutButton";
import { SectionRule } from "@/components/SectionRule";
import pkg from "@/package.json";

export default async function PerfilPage() {
  const session = await auth();
  const user = session?.user;

  return (
    <div className="flex flex-col gap-[var(--stack)] p-4 lg:p-6">
      <h1 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Perfil</h1>

      <div className="flex items-center gap-3">
        {user?.image ? (
          // avatar do Google (domínio externo, 56px) — next/image não paga o custo aqui
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full" />
        ) : (
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-lg font-bold text-muted-foreground">
            {(user?.name ?? user?.email ?? "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{user?.name ?? "—"}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email ?? ""}</p>
        </div>
      </div>

      <section>
        <SectionRule>Tema</SectionRule>
        <ThemeToggle />
      </section>

      <section>
        <SectionRule>Sessão</SectionRule>
        <LogoutButton />
      </section>

      <p className="text-center text-xs text-muted-foreground">App Finanças v{pkg.version}</p>
    </div>
  );
}
