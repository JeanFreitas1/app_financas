"use client";

import { useState } from "react";
import { AccountFormSheet } from "@/components/AccountFormSheet";

export function NovaContaButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 active:scale-95 transition-transform"
      >
        + Nova conta
      </button>

      <AccountFormSheet
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
