export type QuickAddDefaults = {
  accountId?: string;
  categoryId?: string;
};

const k = (ws: string) => `qa:${ws}`;

export function loadDefaults(
  ws: string,
  storage: Storage
): QuickAddDefaults {
  try {
    return JSON.parse(storage.getItem(k(ws)) || "{}");
  } catch {
    return {};
  }
}

export function saveDefaults(
  ws: string,
  d: QuickAddDefaults,
  storage: Storage
): void {
  storage.setItem(k(ws), JSON.stringify(d));
}
