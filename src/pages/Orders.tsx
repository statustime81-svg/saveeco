import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Check, PackageCheck, Search } from "lucide-react";
import Navbar from "../components/layout/Navbar";
import TopBar from "../components/layout/TopBar";
import Footer from "../components/layout/Footer";
import { supabase } from "../lib/supabase";
import { readOrderHistory, saveOrderReference, type SavedOrderReference } from "../lib/orderHistory";

type TrackedOrder = { order_number: string; order_status: string; payment_status: string; total: number; currency: string; created_at: string; updated_at: string };
type HistoryRow = { ref: SavedOrderReference; order: TrackedOrder | null; error?: string };
const labels: Record<string, string> = { payment_pending: "Payment pending", paid: "Pending", processing: "Preparing", shipped: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled", refund_pending: "Refund pending", refunded: "Refunded" };
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value));

export default function OrdersPage() {
  const [params] = useSearchParams();
  const [number, setNumber] = useState(params.get("order_number") ?? "");
  const [phone, setPhone] = useState("");
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  async function fetchOrder(ref: SavedOrderReference): Promise<HistoryRow> {
    if (!supabase) return { ref, order: null, error: "Order tracking is not configured." };
    const { data, error: requestError } = await supabase.functions.invoke("track-order", { body: { order_number: ref.order_number, phone: ref.phone } });
    if (requestError || data?.error) return { ref, order: null, error: data?.error ?? "Order could not be loaded." };
    return { ref, order: data.order };
  }

  async function refreshHistory() {
    const saved = readOrderHistory();
    if (!saved.length) { setRows([]); return; }
    setLoading(true);
    setRows(await Promise.all(saved.map(fetchOrder)));
    setLoading(false);
  }

  useEffect(() => {
    void refreshHistory();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refreshHistory(); }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  async function lookup(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setError("");
    if (!supabase) { setError("Order tracking is not configured."); setBusy(false); return; }
    const ref = { order_number: number.trim().toUpperCase(), phone: phone.replace(/\D/g, ""), saved_at: new Date().toISOString() };
    const result = await fetchOrder(ref);
    if (!result.order) setError(result.error ?? "Order not found. Check the order number and checkout phone number.");
    else {
      saveOrderReference(ref.order_number, ref.phone);
      setRows((current) => [result, ...current.filter((row) => row.ref.order_number !== ref.order_number)]);
    }
    setBusy(false);
  }

  return <>
    <TopBar /><Navbar />
    <main className="min-h-[65vh] bg-[#fbfaf5] px-4 py-8 font-body text-[#173b25] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-[1000px]">
        <p className="text-[.65rem] font-bold uppercase tracking-[.18em] text-[#6d9252]">Order updates</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Your <span className="saveeco-title-accent">orders</span></h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718071]">Your order history is listed here. Open an order’s tracking page to see its delivery progress and updates.</p>

        <form onSubmit={lookup} className="mt-6 grid gap-3 rounded-2xl border border-[#e1e8dc] bg-white p-4 shadow-sm sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-xs font-semibold text-[#526552]">Order number<input required value={number} onChange={(event) => setNumber(event.target.value.toUpperCase())} placeholder="SE-YYMMDD-..." className="mt-1.5 min-h-11 w-full rounded-xl bg-[#f8faf5] px-3 text-sm outline-none focus:ring-2 focus:ring-[#91bc65]/30" /></label>
          <label className="text-xs font-semibold text-[#526552]">Checkout phone number<input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Phone used when ordering" className="mt-1.5 min-h-11 w-full rounded-xl bg-[#f8faf5] px-3 text-sm outline-none focus:ring-2 focus:ring-[#91bc65]/30" /></label>
          <button disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17652b] px-5 text-sm font-bold text-white disabled:opacity-60"><Search size={15} />{busy ? "Checking…" : "Find order"}</button>
        </form>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <section className="mt-8">
          <div className="flex items-center justify-between gap-3"><h2 className="font-heading text-xl font-semibold">Order history</h2>{(loading || rows.length > 0) && <span className="text-xs text-[#788675]">{loading ? "Updating…" : "Updates refresh automatically"}</span>}</div>
          {!loading && rows.length === 0 && <div className="mt-4 rounded-2xl border border-dashed border-[#dbe5d3] bg-white p-6 text-center"><PackageCheck className="mx-auto text-[#75a84a]" /><p className="mt-2 text-sm text-[#718071]">No saved orders on this browser yet.</p></div>}
          <div className="mt-4 space-y-3">
            {rows.filter((row) => row.order).map(({ ref, order }) => {
              if (!order) return null;
              const delivered = order.order_status === "delivered";
              return <article key={ref.order_number} className={delivered
                ? "relative overflow-hidden rounded-3xl border border-[#a9d395] bg-[radial-gradient(ellipse_at_top_right,_rgba(121,190,78,.20),_transparent_48%),linear-gradient(110deg,#edf8e7_0%,#f8fcf5_52%,#ffffff_100%)] p-5 shadow-[0_14px_36px_rgba(51,112,43,.13)] sm:p-6"
                : "flex flex-col gap-4 rounded-2xl border border-[#e1e8dc] bg-white p-4 shadow-[0_8px_24px_rgba(24,62,31,.045)] sm:flex-row sm:items-center sm:justify-between sm:p-5"}>
                {delivered ? <>
                  <div aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#8bcc55] via-[#4abd00] to-[#267439]" />
                  <div className="flex flex-col gap-5 pl-1 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[#4abd00] text-[#173b25] shadow-[0_8px_18px_rgba(74,189,0,.22)]"><Check size={28} strokeWidth={3} /></span>
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-2"><span className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#52823b]">Order complete</span><span className="rounded-full border border-[#c6e3b7] bg-white/80 px-2.5 py-1 text-[10px] font-bold text-[#347237]">DELIVERED</span></div>
                        <p className="truncate font-semibold text-[#183e27]">{ref.order_number}</p>
                        <p className="mt-1 text-xs text-[#6e8069]">Delivered successfully · Placed {new Date(order.created_at).toLocaleString("en-IN")}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#dbead2] pt-4 sm:justify-end sm:border-0 sm:pt-0">
                      <strong className="text-base text-[#173b25]">{money(order.total)}</strong>
                      <Link to={`/track/${encodeURIComponent(order.order_number)}`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#a8cf92] bg-white px-4 text-sm font-bold text-[#285d2e] shadow-sm transition hover:-translate-y-0.5 hover:bg-[#f1f8eb] hover:shadow-md">View order <ArrowRight size={15} /></Link>
                    </div>
                  </div>
                </> : <>
                  <div className="min-w-0"><p className="font-semibold text-[#183e27]">{ref.order_number}</p><p className="mt-1 text-xs text-[#7a8777]">Placed {new Date(order.created_at).toLocaleString("en-IN")}</p></div>
                  <div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#f3f7ed] px-3 py-1.5 text-xs font-bold text-[#527844]">{labels[order.order_status] ?? order.order_status}</span><strong className="text-sm">{money(order.total)}</strong><Link to={`/track/${encodeURIComponent(order.order_number)}`} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#4abd00] px-4 text-sm font-bold text-[#173b25] transition hover:-translate-y-0.5 hover:shadow-md">Track order <ArrowRight size={15} /></Link></div>
                </>}
              </article>;
            })}
          </div>
        </section>
        <Link to="/products" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#397d2d] hover:underline">Continue shopping <ArrowRight size={15} /></Link>
      </div>
    </main>
    <Footer />
  </>;
}
