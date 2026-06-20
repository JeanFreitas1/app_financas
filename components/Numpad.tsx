"use client";

import { formatCents } from "@/lib/money";

interface NumpadProps {
  value: string; // string of digit chars representing cents, e.g. "1500"
  onChange: (digits: string) => void;
}

export function Numpad({ value, onChange }: NumpadProps) {
  const displayCents = parseInt(value || "0", 10);

  function handleDigit(d: string) {
    if (value.length >= 9) return; // cap at 9 digits (R$ 9.999.999,99)
    onChange(value + d);
  }

  function handleDelete() {
    onChange(value.slice(0, -1));
  }

  const btnClass =
    "flex h-14 items-center justify-center rounded-xl bg-zinc-100 text-xl font-semibold active:bg-zinc-200 select-none";

  return (
    <div className="flex flex-col gap-2">
      <div className="py-3 text-center text-3xl font-bold tabular-nums">
        {formatCents(displayCents)}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"] as const).map(
          (label, i) => {
            if (label === "") {
              return <div key={`pad-${i}`} />;
            }
            if (label === "⌫") {
              return (
                <button
                  key={`pad-${i}`}
                  type="button"
                  aria-label="apagar"
                  onClick={handleDelete}
                  className={btnClass}
                >
                  {label}
                </button>
              );
            }
            return (
              <button
                key={`pad-${i}`}
                type="button"
                onClick={() => handleDigit(label)}
                className={btnClass}
              >
                {label}
              </button>
            );
          },
        )}
      </div>
    </div>
  );
}
