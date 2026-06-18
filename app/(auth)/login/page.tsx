import { signIn } from "@/lib/auth";

export default function Login() {
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={async () => { "use server"; await signIn("google", { redirectTo: "/api/post-login" }); }}>
        <button className="rounded-lg border px-6 py-3 text-base font-medium shadow-sm">
          Entrar com Google
        </button>
      </form>
    </main>
  );
}
