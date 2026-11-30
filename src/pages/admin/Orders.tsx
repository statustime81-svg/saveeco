import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  PackageCheck,
  RefreshCw,
  Save,
  Search,
  ShoppingBag,
  Truck,
  X,
} from "lucide-react";
import { supabase } from "../../lib/supabase";

type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  address_line: string;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  subtotal: number;
  discount_total: number;
  shipping_fee: number;
  tax_total: number;
  total: number;
  order_status: string;
  payment_status: string;
  razorpay_payment_id: string | null;
  courier_name: string | null;
  courier_phone: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  created_at: string;
  notes: string | null;
};

type Item = {
  product_name: string;
  pack_size: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

const statuses = [
  "payment_pending",
  "paid",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
  "refund_pending",
  "refunded",
];

const label = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

const orderStatusLabels: Record<string, string> = {
  payment_pending: "Payment pending",
  paid: "Pending",
  processing: "Preparing",
  shipped: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refund_pending: "Refund pending",
  refunded: "Refunded",
};

const orderStatusLabel = (status: string) => orderStatusLabels[status] ?? label(status);

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(value));

const dateTime = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));

function statusTone(status: string) {
  if (status === "delivered") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (status === "shipped") return "border-sky-200 bg-sky-50 text-sky-800";
  if (status === "processing") return "border-violet-200 bg-violet-50 text-violet-800";
  if (status === "cancelled" || status === "refunded") return "border-rose-200 bg-rose-50 text-rose-800";
  if (status === "refund_pending" || status === "payment_pending") return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-[#dce8d2] bg-[#f3f8ee] text-[#38683a]";
}

function paymentTone(status: string) {
  if (status === "paid") return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (status === "failed" || status === "refunded") return "border-rose-200 bg-rose-50 text-rose-800";
  return "border-amber-200 bg-amber-50 text-amber-800";
}

export default function AdminOrders() {
  const [rows, setRows] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Order | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function load() {
    if (!supabase) return;
    setLoading(true);
    setError("");
    const { data, error: loadError } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(250);
    if (loadError) setError(loadError.message);
    else setRows((data ?? []) as Order[]);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function openOrder(order: Order) {
    setSelected(order);
    setItems([]);
    if (!supabase) return;
    const { data, error: itemError } = await supabase
      .from("order_items")
      .select("product_name,pack_size,quantity,unit_price,line_total")
      .eq("order_id", order.id);
    if (itemError) setError(itemError.message);
    else setItems((data ?? []) as Item[]);
  }

  async function copyCustomerLink() {
    if (!selected) return;
    const host = window.location.hostname;
    const base = host === "localhost" || host === "127.0.0.1" ? "https://saveeco.vercel.app" : window.location.origin;
    const link = `${base}/track/${encodeURIComponent(selected.order_number)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt("Copy this secure customer tracking link. The customer will also need the checkout phone number:", link);
    }
  }

  async function save() {
    if (!selected || !supabase) return;
    setBusy(true);
    setError("");
    const { error: saveError } = await supabase
      .from("orders")
      .update({
        order_status: selected.order_status,
        payment_status: selected.payment_status,
        courier_name: selected.courier_name,
        courier_phone: selected.courier_phone,
        tracking_number: selected.tracking_number,
        tracking_url: selected.tracking_url,
        notes: selected.notes,
      })
      .eq("id", selected.id);
    if (saveError) setError(saveError.message);
    else await load();
    setBusy(false);
  }

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((order) => {
      const matchesStatus = filter === "all" || order.order_status === filter;
      const matchesSearch = !query || `${order.order_number} ${order.customer_name} ${order.customer_phone} ${order.customer_email}`.toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [rows, filter, search]);

  const counts = useMemo(
    () => ({
      total: rows.length,
      pending: rows.filter((order) => ["payment_pending", "paid"].includes(order.order_status)).length,
      moving: rows.filter((order) => ["processing", "shipped"].includes(order.order_status)).length,
      delivered: rows.filter((order) => order.order_status === "delivered").length,
    }),
    [rows],
  );

  const input = "mt-1 h-10 w-full rounded-xl border border-[#dce5d7] bg-white px-3 text-sm text-[#173b25] outline-none transition focus:border-[#82b75a] focus:ring-2 focus:ring-[#82b75a]/15";
  const stats = [
    { label: "All orders", value: counts.total, Icon: ShoppingBag, tone: "bg-[#eef6e8] text-[#34772d]" },
    { label: "Needs attention", value: counts.pending, Icon: Clock3, tone: "bg-amber-50 text-amber-700" },
    { label: "In fulfilment", value: counts.moving, Icon: Truck, tone: "bg-sky-50 text-sky-700" },
    { label: "Delivered", value: counts.delivered, Icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
  ];

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 pb-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[.65rem] font-bold uppercase tracking-[.18em] text-[#72934e]">Customer purchases</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold text-[#153b25]">Orders</h1>
          <p className="mt-1.5 text-sm text-[#718071]">Find an order, review customer details, and update its delivery progress.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#dce5d7] bg-white px-4 text-sm font-semibold text-[#173b25] transition hover:bg-[#f5f8ef] disabled:opacity-60">
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          {loading ? "Refreshing…" : "Refresh orders"}
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(({ label: title, value, Icon, tone }) => (
          <article key={title} className="flex min-h-[92px] items-center gap-3 rounded-2xl border border-[#e3eadc] bg-white px-4 py-3 shadow-[0_3px_14px_rgba(28,57,34,.035)]">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={19} /></span>
            <div><p className="text-xs font-medium text-[#788675]">{title}</p><p className="mt-0.5 text-2xl font-semibold leading-none text-[#153b25]">{value}</p></div>
          </article>
        ))}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#e2e9da] bg-white shadow-[0_5px_20px_rgba(28,57,34,.045)]">
        <div className="flex flex-col gap-3 border-b border-[#edf0e8] p-4 md:flex-row md:items-center">
          <label className="relative flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7b8977]" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search order number, customer, phone or email" className="h-11 w-full rounded-xl border border-[#dce5d7] bg-[#fdfefa] pl-10 pr-3 text-sm outline-none transition placeholder:text-[#98a294] focus:border-[#82b75a] focus:ring-2 focus:ring-[#82b75a]/15" />
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#73816f]">
            <span className="whitespace-nowrap">Order status</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-11 min-w-[178px] rounded-xl border border-[#dce5d7] bg-white px-3 text-sm font-medium text-[#173b25] outline-none focus:border-[#82b75a]">
              <option value="all">All statuses</option>
              {statuses.map((status) => <option key={status} value={status}>{orderStatusLabel(status)}</option>)}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between px-4 py-3 text-xs text-[#7b8778]">
          <span><strong className="font-semibold text-[#385b38]">{shown.length}</strong> orders shown</span>
          {(search || filter !== "all") && <button onClick={() => { setSearch(""); setFilter("all"); }} className="font-semibold text-[#34772d] hover:underline">Clear filters</button>}
        </div>

        {shown.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#f3f8ee] text-[#61914e]"><ShoppingBag size={21} /></span>
            <p className="mt-3 font-semibold text-[#385b38]">No orders found</p>
            <p className="mt-1 text-sm text-[#899487]">Try a different search or status filter.</p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="bg-[#f5f8ef] text-[11px] font-bold uppercase tracking-[.09em] text-[#70816b]">
                  <tr>
                    <th className="px-5 py-3.5">Order</th><th className="px-4 py-3.5">Customer</th><th className="px-4 py-3.5">Placed</th><th className="px-4 py-3.5">Total</th><th className="px-4 py-3.5">Payment</th><th className="px-4 py-3.5">Delivery status</th><th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((order) => (
                    <tr key={order.id} className="border-t border-[#edf0e8] transition-colors hover:bg-[#fbfcf8]">
                      <td className="px-5 py-4"><span className="font-semibold text-[#173b25]">{order.order_number}</span><small className="mt-1 block text-[11px] text-[#899487]">{dateTime(order.created_at)}</small></td>
                      <td className="px-4 py-4"><span className="font-medium text-[#304b35]">{order.customer_name}</span><small className="mt-1 block text-xs text-[#7a8777]">{order.customer_phone}</small></td>
                      <td className="px-4 py-4 text-[#667663]">{new Date(order.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</td>
                      <td className="px-4 py-4 font-semibold text-[#173b25]">{money(order.total)}</td>
                      <td className="px-4 py-4"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize ${paymentTone(order.payment_status)}`}>{label(order.payment_status)}</span></td>
                      <td className="px-4 py-4"><span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusTone(order.order_status)}`}><span className="size-1.5 rounded-full bg-current" />{orderStatusLabel(order.order_status)}</span></td>
                      <td className="px-5 py-4 text-right"><button onClick={() => void openOrder(order)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#dce5d7] bg-white px-3.5 text-xs font-semibold text-[#286235] transition hover:border-[#a9c497] hover:bg-[#f4f8ef]">Manage order <span aria-hidden="true">→</span></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-[#edf0e8] md:hidden">
              {shown.map((order) => (
                <article key={order.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><p className="break-all text-sm font-semibold text-[#173b25]">{order.order_number}</p><p className="mt-1 text-xs text-[#899487]">{dateTime(order.created_at)}</p></div>
                    <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold ${statusTone(order.order_status)}`}>{orderStatusLabel(order.order_status)}</span>
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <div><p className="text-sm font-medium text-[#304b35]">{order.customer_name}</p><p className="mt-0.5 text-xs text-[#7a8777]">{order.customer_phone}</p><span className={`mt-2 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${paymentTone(order.payment_status)}`}>{label(order.payment_status)}</span></div>
                    <div className="text-right"><p className="font-semibold text-[#173b25]">{money(order.total)}</p><button onClick={() => void openOrder(order)} className="mt-2 rounded-lg bg-[#17652b] px-3 py-2 text-xs font-semibold text-white">Manage</button></div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {selected && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#102217]/55 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
          <section role="dialog" aria-modal="true" aria-label={`Manage order ${selected.order_number}`} className="mx-auto my-4 max-w-5xl overflow-hidden rounded-3xl border border-white/60 bg-[#fffefa] shadow-2xl">
            <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#e8ecdf] bg-[#fffefa]/95 p-5 backdrop-blur sm:px-7">
              <div className="min-w-0"><p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#72934e]">Order management</p><h2 className="mt-1 break-all font-heading text-xl font-semibold text-[#153b25] sm:text-2xl">{selected.order_number}</h2><p className="mt-1 text-xs text-[#7b8778]">Placed {dateTime(selected.created_at)}</p></div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close order details" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#dce5d7] text-[#536752] transition hover:bg-[#f2f6ed]"><X size={18} /></button>
            </header>

            <div className="grid gap-4 p-4 sm:p-6 lg:grid-cols-[.95fr_1.05fr]">
              <section className="rounded-2xl border border-[#e5ebdf] bg-white p-4 sm:p-5">
                <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-[#edf6e7] text-[#43813a]"><ShoppingBag size={16} /></span><h3 className="font-heading text-lg font-semibold text-[#153b25]">Customer & items</h3></div>
                <div className="mt-4 rounded-xl bg-[#f7f9f3] p-3.5">
                  <p className="font-semibold text-[#254b2e]">{selected.customer_name}</p><a className="mt-1 block text-sm text-[#3f7442] hover:underline" href={`tel:${selected.customer_phone}`}>{selected.customer_phone}</a><a className="mt-0.5 block break-all text-sm text-[#3f7442] hover:underline" href={`mailto:${selected.customer_email}`}>{selected.customer_email}</a>
                  <p className="mt-3 text-sm leading-6 text-[#657360]">{selected.address_line}{selected.landmark ? `, ${selected.landmark}` : ""}<br />{selected.city}, {selected.state} {selected.pincode}</p>
                </div>
                <div className="mt-4 space-y-2">
                  {items.length === 0 ? <p className="rounded-xl border border-dashed border-[#dce5d7] px-3 py-4 text-sm text-[#7b8778]">No item details available.</p> : items.map((item, index) => <div key={`${item.product_name}-${index}`} className="flex justify-between gap-3 text-sm"><span className="text-[#586854]">{item.product_name}<small className="block text-xs text-[#8b9686]">{item.pack_size} × {item.quantity}</small></span><span className="shrink-0 font-medium text-[#304b35]">{money(item.line_total)}</span></div>)}
                </div>
                <div className="mt-4 space-y-1.5 border-t border-[#e8ecdf] pt-3 text-sm text-[#687568]">
                  <p className="flex justify-between gap-3"><span>Subtotal</span><span>{money(selected.subtotal)}</span></p><p className="flex justify-between gap-3"><span>Discount / delivery / tax</span><span>{money(-selected.discount_total + selected.shipping_fee + selected.tax_total)}</span></p><p className="flex justify-between gap-3 border-t border-[#e8ecdf] pt-2 text-base font-bold text-[#173b25]"><span>Order total</span><span>{money(selected.total)}</span></p>
                  <p className="pt-1 text-xs">Payment: <span className={`ml-1 inline-flex rounded-full border px-2 py-0.5 font-semibold capitalize ${paymentTone(selected.payment_status)}`}>{label(selected.payment_status)}</span></p>
                </div>
              </section>

              <section className="space-y-4">
                <div className="rounded-2xl border border-[#e5ebdf] bg-white p-4 sm:p-5">
                  <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-[#edf6e7] text-[#43813a]"><PackageCheck size={17} /></span><div><h3 className="font-heading text-lg font-semibold text-[#153b25]">Delivery progress</h3><p className="text-xs text-[#7b8778]">Update the status customers see on their tracking page.</p></div></div>
                  <label className="mt-4 block text-xs font-semibold text-[#536752]">Order status<select className={input} value={selected.order_status} onChange={(event) => setSelected({ ...selected, order_status: event.target.value })}>{statuses.map((status) => <option key={status} value={status}>{orderStatusLabel(status)}</option>)}</select></label>
                  <label className="mt-3 block text-xs font-semibold text-[#536752]">Payment status<select className={input} value={selected.payment_status} onChange={(event) => setSelected({ ...selected, payment_status: event.target.value })}>{["pending", "paid", "failed", "expired", "refund_pending", "refunded"].map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></label>
                  <div className="mt-4 rounded-xl border border-[#e2e9dc] bg-[#f7faf3] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-bold text-[#385b38]">Customer tracking link</p><p className="mt-0.5 text-xs text-[#788675]">Share this link so the customer can follow delivery updates.</p></div><button type="button" onClick={() => void copyCustomerLink()} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-white px-3 text-xs font-bold text-[#34772d] shadow-sm ring-1 ring-[#dce8d2] transition hover:bg-[#eff7e9]">{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Link copied" : "Copy link"}</button></div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#e5ebdf] bg-white p-4 sm:p-5">
                  <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-sky-50 text-sky-700"><Truck size={17} /></span><div><h3 className="font-heading text-lg font-semibold text-[#153b25]">Courier details</h3><p className="text-xs text-[#7b8778]">Add carrier information when the parcel is dispatched.</p></div></div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-[#536752]">Courier name<input className={input} value={selected.courier_name ?? ""} onChange={(event) => setSelected({ ...selected, courier_name: event.target.value })} /></label>
                    <label className="block text-xs font-semibold text-[#536752]">Delivery person phone<input type="tel" className={input} value={selected.courier_phone ?? ""} onChange={(event) => setSelected({ ...selected, courier_phone: event.target.value })} /></label>
                    <label className="block text-xs font-semibold text-[#536752] sm:col-span-2">Tracking / AWB number<input placeholder="Enter the courier-provided AWB number" className={input} value={selected.tracking_number ?? ""} onChange={(event) => setSelected({ ...selected, tracking_number: event.target.value })} /></label>
                    <label className="block text-xs font-semibold text-[#536752] sm:col-span-2">Courier tracking website URL<input type="url" placeholder="https://courier.example/track/…" className={input} value={selected.tracking_url ?? ""} onChange={(event) => setSelected({ ...selected, tracking_url: event.target.value })} /><span className="mt-1 block font-normal text-[#788675]">Paste the courier’s actual tracking page, if available.</span></label>
                    <label className="block text-xs font-semibold text-[#536752] sm:col-span-2">Internal note<textarea className={`${input} h-20 resize-y py-2`} value={selected.notes ?? ""} onChange={(event) => setSelected({ ...selected, notes: event.target.value })} /></label>
                  </div>
                </div>
              </section>
            </div>

            <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-[#e8ecdf] bg-[#fffefa]/95 px-4 py-3 backdrop-blur sm:px-6">
              <p className="text-xs text-[#84907f]">Save to publish delivery updates to the tracking page.</p>
              <button disabled={busy} onClick={() => void save()} className="inline-flex h-11 items-center gap-2 rounded-full bg-[#4abd00] px-5 text-sm font-bold text-[#173b25] shadow-[0_5px_14px_rgba(74,189,0,.16)] transition hover:bg-[#43ad00] disabled:opacity-60"><Save size={15} />{busy ? "Saving…" : "Save order updates"}</button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
