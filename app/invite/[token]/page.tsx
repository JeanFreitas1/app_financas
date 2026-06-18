import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { acceptInviteCore } from "@/lib/actions/members.core";
import { revalidatePath } from "next/cache";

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
    <main className="min-h-dvh grid place-items-center p-6">
      <form action={accept}>
        <button className="rounded border px-6 py-3">Aceitar convite</button>
      </form>
    </main>
  );
}
