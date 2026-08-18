import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { acceptInviteCore } from "@/lib/actions/members.core";
import { revalidatePath } from "next/cache";
import { AuthShell } from "@/components/AuthShell";

export default async function InviteLanding({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=/invite/${token}`);
  async function accept() {
    "use server";
    await acceptInviteCore(token, session!.user!.id!, session!.user!.email!);
    revalidatePath("/", "layout");
    redirect("/api/post-login");
  }
  return (
    <AuthShell titulo="Convite" descricao="Você foi convidado para um espaço compartilhado.">
      <form action={accept}>
        <button className="btn btn-primary w-full py-3">Aceitar convite</button>
      </form>
    </AuthShell>
  );
}
