"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

interface QuickAddContextValue {
  open: boolean;
  openQuickAdd: () => void;
  closeQuickAdd: () => void;
}

const QuickAddContext = createContext<QuickAddContextValue | null>(null);

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  const openQuickAdd = () => setOpen(true);
  const closeQuickAdd = () => setOpen(false);

  return (
    <QuickAddContext.Provider value={{ open, openQuickAdd, closeQuickAdd }}>
      {children}
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAddContextValue {
  const ctx = useContext(QuickAddContext);
  if (ctx === null) {
    throw new Error("useQuickAdd() deve ser usado dentro de <QuickAddProvider>");
  }
  return ctx;
}
