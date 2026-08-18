"use client";

import { useState } from "react";
import { clearSwCaches } from "@/lib/client/clearSwCaches";
import { logout } from "@/lib/actions/logout";

export function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      try {
        await clearSwCaches(); // antes do signOut: sem telas financeiras offline pós-logout
      } catch (e) {
        // melhor sair sem limpar do que não sair — falha de cache não bloqueia o logout
        console.error("[logout] falha ao limpar caches do SW:", e);
      }
      await logout();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={handleLogout} disabled={busy} className="btn btn-danger w-full py-3">
      {busy ? "Saindo…" : "Sair"}
    </button>
  );
}
