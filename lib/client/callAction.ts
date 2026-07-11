import type { ActionResult } from "@/lib/actions/defineAction";

/** Chokepoint client p/ invocar actions: offline/fetch error vira ActionResult
 *  legível em vez de exceção opaca. NÃO usar com actions que redirecionam. */
export async function callAction<T>(invoke: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await invoke();
  } catch {
    return { ok: false, error: { code: "OFFLINE", message: "Sem conexão. Tente novamente." } };
  }
}
