import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Boxes, PackageCheck, RefreshCw, Save, Search } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { PUBLIC_MINIMUM_STOCK } from "../../lib/inventory";

type ProductRow = { id: string; name_en: string; is_active: boolean; show_price: boolean; is_upcoming: boolean };
type VariantRow = { id: string; product_id: string; pack_size: string; sku: string | null; price: number; stock_qty: number; reserved_qty: number; is_active: boolean };
type InventoryRow = VariantRow & { product_name: string; sold: number };
const LOW_STOCK_LIMIT = PUBLIC_MINIMUM_STOCK;

export default function AdminInventory() {
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  async function load() {
    if (!supabase) { setError("Supabase is not configured."); setLoading(false); return; }
    setLoading(true); setError("");
    const [variantResult, productResult, itemResult, orderResult] = await Promise.all([
      supabase.from("product_variants").select("id,product_id,pack_size,sku,price,stock_qty,reserved_qty,is_active").order("created_at", { ascending: false }).range(0, 9999),
      supabase.from("products").select("id,name_en,is_active,show_price,is_upcoming").range(0, 9999),
      supabase.from("order_items").select("variant_id,quantity,order_id").range(0, 9999),
      supabase.from("orders").select("id,payment_status,order_status").range(0, 9999),
    ]);
    const failure = variantResult.error ?? productResult.error ?? itemResult.error ?? orderResult.error;
    if (failure) { setError(failure.message); setLoading(false); return; }
    const products = new Map<string, ProductRow>((productResult.data ?? []).map((p: any) => [p.id, p]));
    const orders = new Map<string, { payment_status: string; order_status: string }>((orderResult.data ?? []).map((o: any) => [o.id, o]));
    const sold = new Map<string, number>();
    for (const item of itemResult.data ?? []) {
      const order = orders.get(item.order_id);
      if (item.variant_id && order?.payment_status === "paid" && order.order_status !== "cancelled") {
        sold.set(item.variant_id, (sold.get(item.variant_id) ?? 0) + Number(item.quantity));
      }
    }
    const next = (variantResult.data ?? []).map((variant: any) => {
      const product = products.get(variant.product_id);
      return { ...variant, product_name: product?.name_en ?? "Unknown product", sold: sold.get(variant.id) ?? 0 } as InventoryRow;
    });
    setRows(next);
    setDrafts(Object.fromEntries(next.map((row) => [row.id, String(row.stock_qty)])));
    setLoading(false);
  }

  useEffect(() => { void load(); }, []);

  async function saveStock(row: InventoryRow) {
    if (!supabase) return;
    const nextStock = Number(drafts[row.id]);
    if (!Number.isInteger(nextStock) || nextStock < row.reserved_qty) {
      setError(`Stock for ${row.product_name} must be a whole number and cannot be below ${row.reserved_qty} reserved units.`);
      return;
    }
    setBusyId(row.id); setError(""); setMessage("");
    const { error: updateError } = await supabase.from("product_variants").update({ stock_qty: nextStock }).eq("id", row.id);
    if (updateError) setError(updateError.message);
    else { setMessage(`Stock updated for ${row.product_name} · ${row.pack_size}.`); await queryClient.invalidateQueries({ queryKey: ["products"] }); await load(); }
    setBusyId("");
  }

  const visible = useMemo(() => rows.filter((row) => `${row.product_name} ${row.pack_size} ${row.sku ?? ""}`.toLowerCase().includes(search.toLowerCase())), [rows, search]);
  const lowCount = rows.filter((row) => row.is_active && row.stock_qty - row.reserved_qty > 0 && row.stock_qty - row.reserved_qty <= LOW_STOCK_LIMIT).length;
  const outCount = rows.filter((row) => row.is_active && row.stock_qty - row.reserved_qty <= 0).length;

  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[.62rem] font-bold uppercase tracking-[.18em] text-[#72934e]">Stock control</p><h1 className="mt-1 font-heading text-3xl font-semibold">Inventory</h1><p className="mt-2 text-sm text-[#718071]">See stock by pack, paid units sold, and update the quantity on hand. Low stock means {LOW_STOCK_LIMIT} or fewer available units.</p></div><button onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#dce5d7] bg-white px-4 text-sm font-semibold"><RefreshCw size={15}/>Refresh</button></header>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="rounded-xl border border-[#d5e8c6] bg-[#f3f9ed] p-3 text-sm text-[#326a31]">{message}</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-[#e2e9da] bg-white p-4"><p className="flex items-center gap-2 text-xs font-semibold text-[#718071]"><Boxes size={15}/> Pack rows</p><strong className="mt-2 block font-heading text-2xl">{rows.length}</strong></div>
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><p className="flex items-center gap-2 text-xs font-semibold text-amber-800"><AlertTriangle size={15}/> Low stock</p><strong className="mt-2 block font-heading text-2xl text-amber-900">{lowCount}</strong></div>
      <div className="rounded-2xl border border-red-200 bg-red-50 p-4"><p className="flex items-center gap-2 text-xs font-semibold text-red-800"><PackageCheck size={15}/> Out of stock</p><strong className="mt-2 block font-heading text-2xl text-red-900">{outCount}</strong></div>
    </div>
    <section className="overflow-hidden rounded-2xl border border-[#e2e9da] bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-[#edf0e8] p-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-heading text-lg font-semibold">Pack stock</h2><p className="mt-1 text-xs text-[#788675]">Paid orders are counted as sold. Cancelled orders are excluded after their stock is restored.</p></div><label className="relative block w-full sm:max-w-xs"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#7b8977]"/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product or pack" className="h-10 w-full rounded-xl border border-[#dce5d7] pl-9 pr-3 text-sm outline-none focus:border-[#82b75a]"/></label></div>
      {loading ? <p className="p-6 text-sm text-[#718071]">Loading inventory…</p> : visible.length === 0 ? <p className="p-6 text-sm text-[#718071]">No pack rows found. Add pack sizes from Products → Manage packs.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[940px] text-left text-sm"><thead className="bg-[#f5f8ef] text-[11px] uppercase tracking-wide text-[#6d806a]"><tr><th className="p-3">Product / pack</th><th className="p-3">Price</th><th className="p-3">In stock</th><th className="p-3">Reserved</th><th className="p-3">Available</th><th className="p-3">Sold</th><th className="p-3">Status</th><th className="p-3">Update stock</th></tr></thead><tbody>{visible.map((row) => { const available = Math.max(0, row.stock_qty - row.reserved_qty); const out = !row.is_active || available === 0; const low = !out && available <= LOW_STOCK_LIMIT; return <tr key={row.id} className="border-t border-[#edf0e8]"><td className="p-3"><strong className="block">{row.product_name}</strong><span className="text-xs text-[#7b8778]">{row.pack_size}{row.sku ? ` · ${row.sku}` : ""}</span></td><td className="p-3">₹{Number(row.price).toFixed(2)}</td><td className="p-3 font-semibold">{row.stock_qty}</td><td className="p-3">{row.reserved_qty}</td><td className="p-3 font-semibold">{available}</td><td className="p-3">{row.sold}</td><td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${out ? "bg-red-50 text-red-700" : low ? "bg-amber-50 text-amber-800" : "bg-[#edf7e7] text-[#39732c]"}`}>{out ? "Out of stock" : low ? "Low stock" : "In stock"}</span></td><td className="p-3"><div className="flex items-center gap-2"><input type="number" min={row.reserved_qty} step="1" aria-label={`Set stock for ${row.product_name} ${row.pack_size}`} value={drafts[row.id] ?? row.stock_qty} onChange={(e) => setDrafts((value) => ({ ...value, [row.id]: e.target.value }))} className="h-9 w-20 rounded-lg border border-[#dce5d7] px-2 text-sm outline-none focus:border-[#82b75a]"/><button disabled={busyId === row.id} onClick={() => void saveStock(row)} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#17652b] px-3 text-xs font-bold text-white disabled:opacity-60"><Save size={13}/>{busyId === row.id ? "Saving" : "Save"}</button></div></td></tr>; })}</tbody></table></div>}
    </section>
    <p className="text-xs leading-5 text-[#7b8777]">Five or fewer available units disables online purchase and shows “Out of stock” on the public product. The Upcoming setting stays under admin control.</p>
  </div>;
}
