export type SavedOrderReference = { order_number: string; phone: string; saved_at: string };
const KEY = "saveeco-order-history-v1";
export function readOrderHistory(): SavedOrderReference[] {
  try { const rows = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(rows) ? rows : []; } catch { return []; }
}
export function saveOrderReference(order_number: string, phone: string) {
  const normalized = phone.replace(/\D/g, "");
  if (!order_number || normalized.length < 10) return;
  const rows = readOrderHistory().filter((row) => row.order_number !== order_number);
  rows.unshift({ order_number, phone: normalized, saved_at: new Date().toISOString() });
  localStorage.setItem(KEY, JSON.stringify(rows.slice(0, 50)));
}
