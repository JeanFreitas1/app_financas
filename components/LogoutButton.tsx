"use client";

import { useState } from "react";
import { clearSwCaches } from "@/lib/client/clearSwCaches";
import { logout } from "@/lib/actions/logout";

export function LogoutButton() {
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      await clearSwCaches(); // antes do signOut: sem telas financeiras offline pós-logout
      await logout();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={busy}
      className="w-full rounded-xl border border-border bg-card py-3 text-sm font-semibold text-red-600 disabled:opacity-50"
    >
      {busy ? "Saindo…" : "Sair"}
    </button>
  );
}
