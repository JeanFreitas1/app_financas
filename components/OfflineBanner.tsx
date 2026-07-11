"use client";

import { useSyncExternalStore } from "react";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  if (online) return null;
  return (
    <div aria-live="polite" className="bg-amber-600 px-3 py-1.5 text-center text-xs font-medium text-white pt-[env(safe-area-inset-top)]">
      Sem conexão — dados podem estar desatualizados
    </div>
  );
}
