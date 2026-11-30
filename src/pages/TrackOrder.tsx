import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, MapPin, PackageCheck, Phone, RefreshCw, Truck } from "lucide-react";
import Navbar from "../components/layout/Navbar";
import TopBar from "../components/layout/TopBar";
import Footer from "../components/layout/Footer";
import { supabase } from "../lib/supabase";
import { readOrderHistory, saveOrderReference } from "../lib/orderHistory";
import { siteConfig } from "../lib/siteConfig";

type StatusUpdate = { status: string; created_at: string };
type TrackedOrder = {
  order_number: string; order_status: string; payment_status: string; payment_method?: string | null; total: number; currency: string;
  created_at: string; updated_at: string; customer_name: string; customer_phone: string; customer_email: string;
  address_line: string; landmark: string | null; city: string; state: string; pincode: string;
  courier_name: string | null; courier_phone: string | null; tracking_number: string | null; tracking_url: string | null;
  delivery_note?: string | null;
  customer_note?: string | null;
  notes?: string | null;
  items: { product_name: string; pack_size: string; quantity: number; image_url: string | null }[];
  status_updates?: StatusUpdate[];
};
const statusLabels: Record<string, string> = {
  payment_pending: "Payment pending", paid: "Order confirmed", processing: "Preparing your order",
  shipped: "Out for delivery", delivered: "Delivered", cancelled: "Cancelled",
  refund_pending: "Refund pending", refunded: "Refunded",
};
const flow = ["paid", "processing", "shipped", "delivered"];
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value));
const dateTime = (value: string) => new Date(value).toLocaleString("en-IN");
const paymentLabel = (order: Pick<TrackedOrder, "payment_status" | "payment_method">) => {
  const method = order.payment_method?.trim().toLowerCase();
  if (method === "cod" || method === "cash_on_delivery" || method === "cash on delivery") return "COD";
  return order.payment_status === "paid" ? "Paid" : order.payment_status.replaceAll("_", " ");
};

export default function TrackOrderPage() {
  const { orderNumber = "" } = useParams();
  const normalized = decodeURIComponent(orderNumber).toUpperCase();
  const saved = readOrderHistory().find((row) => row.order_number === normalized);
  const [phone, setPhone] = useState(saved?.phone ?? "");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const polling = useRef(false);
  const support = siteConfig.phonePrimary;

  const lookup = useCallback(async (rawPhone: string, silent = false) => {
    if (polling.current) return;
    polling.current = true;
    if (!silent) {
      setBusy(true);
      setError("");
    }
    if (!supabase) {
      if (!silent) setError("Order tracking is not configured.");
      polling.current = false;
      if (!silent) setBusy(false);
      return;
    }
    const clean = rawPhone.replace(/\D/g, "");
    if (clean.length < 10 || clean.length > 15) {
      if (!silent) setError("Enter the phone number used at checkout.");
      polling.current = false;
      if (!silent) setBusy(false);
      return;
    }
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("track-order", {
        body: { order_number: normalized, phone: clean },
      });
      if (invokeError || data?.error) {
        if (!silent) {
          setOrder(null);
          setError(data?.error ?? "Order details could not be loaded. Check your phone number.");
        }
      } else {
        setOrder(data.order as TrackedOrder);
        saveOrderReference(normalized, clean);
      }
    } catch {
      if (!silent) setError("Order details could not be loaded. Please try again.");
    } finally {
      polling.current = false;
      if (!silent) setBusy(false);
    }
  }, [normalized]);

  useEffect(() => {
    if (saved?.phone) void lookup(saved.phone);
  }, [lookup]);

  useEffect(() => {
    if (!order || !phone) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void lookup(phone, true);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [lookup, Boolean(order), phone]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    await lookup(phone);
  }

  const current = order ? flow.indexOf(order.order_status) : -1;
  const delivered = order?.order_status === "delivered";
  const cancelled = !!order && (order.order_status === "cancelled" || order.order_status.startsWith("refund") || order.order_status === "refunded");
  const updates = order?.status_updates?.length ? order.status_updates : order ? [{ status: order.order_status, created_at: order.updated_at }] : [];
  const historyUpdates = order?.payment_status === "paid"
    ? updates.filter((item) => item.status !== "payment_pending")
    : updates;
  const latestUpdate = updates.at(-1);
  const deliveryNote = order?.delivery_note?.trim() || order?.customer_note?.trim() || order?.notes?.trim() || "";
  const safeCourierNumber = order?.tracking_number && order.tracking_number !== order.order_number && !/^https?:\/\//i.test(order.tracking_number) ? order.tracking_number : null;
  const address = order ? [order.address_line, order.landmark, [order.city, order.state, order.pincode].filter(Boolean).join(", ")].filter(Boolean) : [];

  return <>
    <TopBar />
    <Navbar />
    <main className="min-h-[65vh] bg-[#f6f8f0] px-4 py-8 font-body text-[#173b25] sm:px-8 sm:py-12">
      <div className="mx-auto max-w-[1000px]">
        <Link to="/orders" className="inline-flex items-center gap-2 text-sm font-semibold text-[#4e7650] hover:underline"><ArrowLeft size={16} />Back to orders</Link>
        <div className={`mt-5 rounded-3xl border bg-white p-5 shadow-sm transition-colors duration-500 sm:p-8 ${delivered ? "border-[#b9d9a8] shadow-[0_14px_40px_rgba(59,125,45,.10)]" : "border-[#e1e8dc]"}`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[.65rem] font-bold uppercase tracking-[.18em] text-[#6d9252]">Shipment tracking</p>
              <h1 className="mt-1 font-heading text-2xl font-semibold sm:text-3xl">{delivered ? "Your order is delivered" : "Track your order"}</h1>
              <p className="mt-2 text-sm text-[#718071]">Order <strong className="text-[#24472b]">{normalized}</strong></p>
            </div>
            {order && <button onClick={() => void lookup(phone)} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#dbe5d3] px-4 text-sm font-semibold hover:bg-[#f5f8ef] disabled:opacity-60"><RefreshCw size={15} className={busy ? "animate-spin" : ""} />Refresh</button>}
          </div>

          {!order && <form onSubmit={submit} className="mt-6 grid gap-3 rounded-2xl bg-[#f7f9f3] p-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="text-xs font-semibold text-[#526552]">Phone number used at checkout<input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Enter checkout phone number" className="mt-1.5 min-h-11 w-full rounded-xl border border-[#dce5d7] bg-white px-3 text-sm outline-none focus:border-[#82b75a]" /></label>
            <button disabled={busy} className="min-h-11 rounded-xl bg-[#17652b] px-5 text-sm font-bold text-white disabled:opacity-60">{busy ? "Finding order…" : "View tracking"}</button>
          </form>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

          {order && <>
            {delivered ? <section className="relative mt-7 overflow-hidden rounded-2xl border border-[#cce3be] bg-[radial-gradient(ellipse_at_top_right,_rgba(121,190,78,.22),_transparent_45%),linear-gradient(110deg,#eaf7e2_0%,#f7fbf3_58%,#ffffff_100%)] p-4 sm:px-6 sm:py-5">
              <div aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#8bcc55] via-[#4abd00] to-[#267439]" />
              <div className="relative flex flex-wrap items-center justify-between gap-4 pl-1">
                <div className="flex items-center gap-4"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#4abd00] text-[#173b25] shadow-[0_8px_18px_rgba(74,189,0,.2)]"><Check size={24} strokeWidth={3} /></span><div><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#548341]">Delivery complete</p><p className="mt-1 text-base font-bold text-[#285d2e]">Your order has arrived</p><p className="mt-0.5 text-xs text-[#718071]">Thank you for choosing Save Eco Organic.</p></div></div>
                <div className="rounded-xl border border-white/80 bg-white/75 px-4 py-2.5"><p className="text-[10px] font-bold uppercase tracking-wide text-[#78906c]">Delivered on</p><p className="mt-1 text-xs font-semibold text-[#315f34]">{latestUpdate ? dateTime(latestUpdate.created_at) : dateTime(order.updated_at)}</p></div>
              </div>
            </section> : <section className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-gradient-to-r from-[#eff7e8] to-[#f8faf4] px-4 py-4 sm:px-6">
              <PackageCheck size={21} className="shrink-0 text-[#4c9636]" />
              <p className="text-sm"><span className="font-bold text-[#285d2e]">Current update:</span> {statusLabels[order.order_status] ?? order.order_status}</p>
              <span className="text-xs text-[#718071]">{latestUpdate ? dateTime(latestUpdate.created_at) : dateTime(order.updated_at)}</span>
            </section>}

            {cancelled ? <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">{statusLabels[order.order_status] ?? order.order_status}. Please contact customer care if you need help.</div>
              : order.order_status === "payment_pending" ? <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">Payment is pending. Delivery progress starts after payment confirmation.</div>
                : <section className="mt-7">
                  <div className="flex flex-wrap items-end justify-between gap-2"><h2 className="font-heading text-xl font-semibold">Delivery progress</h2><p className="text-xs text-[#718071]">The latest step is highlighted</p></div>
                  <div className="mt-5 overflow-x-auto pb-2">
                    <div className="relative min-w-[650px] px-2 pt-1">
                      <div className="absolute left-[12.5%] right-[12.5%] top-[18px] h-0.5 rounded-full bg-[#e5ebdf]" />
                      <div className="absolute left-[12.5%] top-[18px] h-0.5 rounded-full bg-[#65aa3d] transition-[width] duration-700 ease-out" style={{ width: `${current < 0 ? 0 : (current / (flow.length - 1)) * 75}%` }} />
                      <div className="relative grid grid-cols-4">
                        {flow.map((step, index) => {
                          const done = current >= index;
                          const active = current === index;
                          const event = [...updates].reverse().find((item) => item.status === step);
                          return <div key={step} className="flex flex-col items-center text-center">
                            <span className={`z-10 grid size-9 place-items-center rounded-full border-2 transition-all duration-500 ${done ? "border-[#4abd00] bg-[#4abd00] text-[#173b25]" : "border-[#e0e8da] bg-white text-[#9aa497]"} ${active ? "shadow-[0_0_0_5px_rgba(101,170,61,.15)]" : ""}`}>
                              {done ? <Check size={17} /> : <span className="text-xs font-bold">{index + 1}</span>}
                            </span>
                            <span className={`mt-3 max-w-[130px] text-xs font-bold sm:text-sm ${done ? "text-[#285d2e]" : "text-[#929b8d]"}`}>{statusLabels[step]}</span>
                            <span className="mt-1 text-[10px] text-[#859080]">{event ? dateTime(event.created_at) : active ? "In progress" : done ? "Completed" : "Waiting"}</span>
                          </div>;
                        })}
                      </div>
                    </div>
                  </div>
                </section>}

            {historyUpdates.length > 0 && <section className="mt-6 rounded-2xl border border-[#e4eadf] bg-[#fcfdf9] p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#78906c]">Order journey</p><h2 className="mt-1 font-heading text-lg font-semibold">Status update history</h2></div><span className="text-xs text-[#859080]">{historyUpdates.length} updates</span></div>
              <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                {historyUpdates.map((item, index) => <div key={`${item.status}-${item.created_at}-${index}`} className="flex min-w-[170px] flex-1 items-start gap-2.5 rounded-xl border border-[#e6ecdf] bg-white px-3 py-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-[#4abd00] ring-4 ring-[#edf7e6]" />
                  <div className="min-w-0"><p className="truncate text-xs font-bold text-[#315f34]">{statusLabels[item.status] ?? item.status}</p><time className="mt-1 block text-[10px] leading-4 text-[#7b8778]">{dateTime(item.created_at)}</time></div>
                </div>)}
              </div>
            </section>}

            <section className="mt-5 grid gap-5 md:grid-cols-2">
              <div className={`rounded-2xl border p-5 transition-colors duration-500 ${delivered ? "border-[#cce3be] bg-gradient-to-b from-[#fbfef8] to-white" : "border-[#e4eadf]"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-heading text-lg font-semibold">Delivery details</h2>{delivered&&<span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f5dd] px-3 py-1.5 text-xs font-bold text-[#32712f]"><Check size={14}/> Delivered</span>}</div>
                <div className="mt-4 rounded-xl bg-[#f7f9f3] p-3.5"><p className="text-[10px] font-extrabold uppercase tracking-[.15em] text-[#78906c]">Delivering to</p><div className="mt-2 flex gap-2.5 text-sm"><span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-[#5a963b] shadow-sm"><MapPin size={16} /></span><p className="leading-6"><strong>{order.customer_name || "Customer"}</strong><br />{address.length ? address.map((line, index) => <span key={`${line}-${index}`}>{line}{index < address.length - 1 && <br />}</span>) : <span className="text-[#788675]">Delivery address is not available. Please contact customer care.</span>}</p></div></div>
                {delivered ? <div className="mt-4 flex items-start gap-3 rounded-xl border border-[#dcebd3] bg-[#f2f9ed] p-3.5"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#4abd00] text-[#173b25]"><Check size={17}/></span><div><p className="text-sm font-bold text-[#285d2e]">Order delivered successfully</p><p className="mt-0.5 text-xs leading-5 text-[#698064]">Your delivery is complete. Thank you for ordering with Save Eco Organic.</p></div></div> : deliveryNote && <div className="mt-4 rounded-xl bg-[#f5f8ef] p-3.5"><p className="text-xs font-bold uppercase tracking-wide text-[#64824f]">Delivery note for customer</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#536752]">{deliveryNote}</p></div>}
                {!delivered && (order.courier_name || safeCourierNumber || order.courier_phone) && <div className="mt-4 border-t border-[#edf0e8] pt-4">
                  <p className="flex items-center gap-2 text-sm font-semibold"><Truck size={16} className="text-[#4b8b37]" />{order.courier_name || "Courier details"}</p>
                  {safeCourierNumber && <p className="mt-2 text-sm text-[#667564]">Courier tracking number: <strong>{safeCourierNumber}</strong></p>}
                  {order.courier_phone && <a href={`tel:${order.courier_phone.replace(/[^\d+]/g, "")}`} className="mt-3 flex items-center gap-2 text-sm font-semibold text-[#397d2d]"><Phone size={15} />Call delivery person</a>}
                </div>}
                <p className="mt-4 border-t border-[#edf0e8] pt-3 text-xs text-[#718071]">Order placed {dateTime(order.created_at)}</p>
              </div>

              <div className="rounded-2xl border border-[#e4eadf] bg-white p-5">
                <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#78906c]">Order summary</p><h2 className="mt-1 font-heading text-lg font-semibold">Items & payment</h2></div><span className="rounded-full bg-[#f3f7ed] px-2.5 py-1 text-[10px] font-bold text-[#527844]">{order.items.length} {order.items.length === 1 ? "item" : "items"}</span></div>
                <div className="mt-4 divide-y divide-[#edf0e8]">{order.items.map((item, index) => <div key={`${item.product_name}-${index}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-3"><span className="grid size-12 shrink-0 overflow-hidden place-items-center rounded-xl border border-[#e6ecdf] bg-[#f7f9f3]">{item.image_url ? <img src={item.image_url} alt="" className="size-full object-cover" /> : <PackageCheck size={20} className="text-[#78a65b]" />}</span><span className="min-w-0 flex-1 text-sm font-semibold text-[#31533a]">{item.product_name}<small className="mt-1 block text-xs font-normal text-[#7b8778]">{item.pack_size} · Qty {item.quantity}</small></span><span className="rounded-lg bg-[#f7f9f3] px-2.5 py-1.5 text-xs font-bold text-[#58734f]">×{item.quantity}</span></div>)}</div>
                <div className="mt-2 flex items-center justify-between border-t border-[#e8ede3] pt-3 text-sm"><span className="text-[#718071]">Payment status</span><strong className={`rounded-full px-2.5 py-1 text-xs capitalize ${order.payment_status === "paid" ? "bg-[#eaf6e2] text-[#32712f]" : "bg-[#f3f7ed] text-[#527844]"}`}>{paymentLabel(order)}</strong></div>
                <div className="mt-3 flex items-center justify-between rounded-xl bg-gradient-to-r from-[#f1f8eb] to-[#f8fbf5] px-3.5 py-3"><span className="text-sm font-semibold text-[#58734f]">Order total</span><strong className="text-lg font-bold text-[#1d5f2d]">{money(order.total)}</strong></div>
              </div>
            </section>

            <div className="mt-5 flex flex-wrap items-center gap-3 text-sm"><a href={`tel:${support.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-2 rounded-full border border-[#dbe5d3] px-4 py-2 font-semibold text-[#397d2d]"><Phone size={15} />Customer care: {support}</a><span className="text-xs text-[#788675]">Order status refreshes every 5 seconds while this page is open.</span></div>
          </>}
        </div>
      </div>
    </main>
    <Footer />
  </>;
}
