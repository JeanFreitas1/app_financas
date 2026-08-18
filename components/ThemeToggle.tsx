"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
  { value: "system", label: "Sistema" },
];

const THEME_COLOR = { light: "#FBFAF6", dark: "#0A0E17" };

function readTheme(): Theme {
  const m = document.cookie.match(/(?:^|; )theme=(light|dark|system)/);
  return (m?.[1] as Theme | undefined) ?? "system";
}

function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", dark ? THEME_COLOR.dark : THEME_COLOR.light);
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");

  // cookie só existe no client — hidrata o estado depois do mount
  useEffect(() => {
    setTheme(readTheme());
  }, []);

  function select(t: Theme) {
    setTheme(t);
    document.cookie = `theme=${t}; path=/; max-age=31536000; SameSite=Lax`;
    applyTheme(t);
  }

  return (
    <div role="radiogroup" aria-label="Tema" className="flex gap-1 rounded-md border border-border p-1">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          onClick={() => select(o.value)}
          className={`flex-1 rounded-sm py-2 text-sm font-medium ${
            theme === o.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
