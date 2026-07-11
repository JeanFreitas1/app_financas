/** Limpa TODOS os caches do SW (runtime + precache). Logout em dispositivo
 *  compartilhado não pode servir telas financeiras da sessão encerrada. */
export async function clearSwCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
}
