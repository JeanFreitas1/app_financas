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
        className="btn btn-primary"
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
