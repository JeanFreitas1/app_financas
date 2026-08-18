import { signIn } from "@/lib/auth";
import { AuthShell } from "@/components/AuthShell";

export default function Login() {
  return (
    <AuthShell titulo="Entrar" descricao="Suas finanças por espaços isolados.">
      <form action={async () => { "use server"; await signIn("google", { redirectTo: "/api/post-login" }); }}>
        <button className="btn btn-primary w-full py-3">Entrar com Google</button>
      </form>
    </AuthShell>
  );
}
