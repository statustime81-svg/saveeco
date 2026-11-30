import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Minus, Plus, ShieldCheck, Trash2 } from "lucide-react";
import Navbar from "../components/layout/Navbar";
import TopBar from "../components/layout/TopBar";
import Footer from "../components/layout/Footer";
import { useCart } from "../components/cart/CartContext";
import { supabase } from "../lib/supabase";
import { saveOrderReference } from "../lib/orderHistory";
import { PUBLIC_MINIMUM_STOCK } from "../lib/inventory";

const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
let razorpayScript: Promise<boolean> | null = null;
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  if (!razorpayScript) razorpayScript = new Promise((resolve) => {
    const script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true); script.onerror = () => resolve(false); document.body.appendChild(script);
  });
  return razorpayScript;
}

type CheckoutDetails = { name: string; phone: string; email: string; address_line: string; landmark: string; city: string; state: string; pincode: string };
export default function CartPage() {
  const { items, subtotal, setQuantity, remove, clear, pendingOrderId, setPendingOrderId, directItem, clearBuyNow } = useCart();
  const [searchParams] = useSearchParams();
  const buyNowVariant = searchParams.get("buy_now");
  const checkoutItems = buyNowVariant ? (directItem?.variant_id === buyNowVariant ? [directItem] : items.filter((item) => item.variant_id === buyNowVariant)) : items;
  const checkoutSubtotal = checkoutItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CheckoutDetails>({ name: "", phone: "", email: "", address_line: "", landmark: "", city: "", state: "", pincode: "" });
  const [coupon, setCoupon] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function startPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice("");
    if (!checkoutItems.length || !supabase) { setError(checkoutItems.length ? "Payment service is not configured." : "Your cart is empty."); return; }
    const client = supabase;
    setBusy(true);
    try {
      const scriptLoaded = await loadRazorpay();
      if (!scriptLoaded) throw new Error("Razorpay Checkout could not load. Check your internet and try again.");
      const { data, error: createError } = await client.functions.invoke("create-payment-order", {
        body: { items: checkoutItems.map(({ variant_id, quantity }) => ({ variant_id, quantity })), customer: form, coupon_code: coupon.trim() || null, order_id: pendingOrderId },
      });
      if (createError || data?.error) throw new Error(data?.error ?? createError?.message ?? "Could not create payment order.");
      setPendingOrderId(data.order_id);
      const options = {
        key: data.key_id, amount: data.amount, currency: data.currency, name: "Save Eco Organic",
        description: `Order ${data.order_number}`, order_id: data.razorpay_order_id,
        prefill: { name: form.name, email: form.email, contact: form.phone },
        theme: { color: "#24732f" },
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const { data: verified, error: verifyError } = await client.functions.invoke("verify-payment", {
              body: { order_id: data.order_id, ...response },
            });
            if (verifyError || verified?.error) throw new Error(verified?.error ?? verifyError?.message ?? "Could not verify payment.");
            saveOrderReference(verified.order_number, form.phone);
            await queryClient.invalidateQueries({ queryKey: ["products"] });
            if (buyNowVariant) { remove(buyNowVariant); clearBuyNow(); } else clear();
            navigate(`/orders?order_number=${encodeURIComponent(verified.order_number)}`);
          } catch (verifyFailure) {
            setPendingOrderId(data.order_id);
            setError(verifyFailure instanceof Error ? verifyFailure.message : "Payment is received, but confirmation is delayed. Keep this cart and retry verification.");
          } finally { setBusy(false); }
        },
        modal: { ondismiss: () => { setPendingOrderId(data.order_id); setNotice("Payment was cancelled. Your cart is saved. You can retry when ready."); setBusy(false); } },
      };
      const Razorpay = window.Razorpay;
      if (!Razorpay) throw new Error("Razorpay Checkout could not initialize. Please try again.");
      const checkout = new Razorpay(options);
      checkout.on("payment.failed", (failure: { error?: { description?: string } }) => {
        setPendingOrderId(data.order_id);
        setError(failure.error?.description ?? "Payment failed. Your cart is saved. Please try again.");
        setBusy(false);
      });
      checkout.open();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to start payment. Please try again.");
      setBusy(false);
    }
  }

  return <><TopBar /><Navbar /><main className="min-h-[60vh] bg-[#fbfaf5] px-4 py-8 font-body text-[#173b25] sm:px-8 sm:py-12">
    <div className="mx-auto max-w-[1180px]">
      <p className="text-[.65rem] font-bold uppercase tracking-[.18em] text-[#6d9252]">Secure checkout</p>
      <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Your <span className="saveeco-title-accent">cart</span></h1>
      <Link to="/products" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#397d2d] hover:underline"><ArrowLeft size={15} /> Continue shopping</Link>
      {!checkoutItems.length ? <section className="mt-7 rounded-3xl border border-[#e3eadc] bg-white p-8 text-center shadow-sm"><h2 className="font-heading text-2xl">Your cart is empty</h2><p className="mt-2 text-sm text-[#718071]">Choose a pack size on any product page to add it here.</p><Link to="/products" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#4abd00] px-5 text-sm font-bold text-[#173b25]">Explore products <ArrowRight size={16} /></Link></section> : <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1fr_.92fr]">
        <section className="space-y-3">{checkoutItems.map((item) => <article key={item.variant_id} className="flex gap-3 rounded-2xl border border-[#e1e9d9] bg-white p-3 shadow-[0_6px_20px_rgba(24,62,31,.045)] sm:gap-4 sm:p-4">
          <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f0f5e9] sm:size-24">{item.image_url ? <img src={item.image_url} alt="" className="h-full w-full object-contain p-2" /> : <span className="text-xs text-[#78936c]">Save Eco</span>}</div>
          <div className="min-w-0 flex-1"><Link to={`/products/${item.category_slug}/${item.product_slug}`} className="font-heading font-semibold text-[#153b25] hover:text-[#398329]">{item.product_name}</Link><p className="mt-1 text-xs text-[#788675]">Pack: {item.pack_size}</p><p className="mt-2 text-sm font-bold text-[#26712e]">{money(item.unit_price)}</p>
            <div className="mt-3 flex items-center justify-between gap-3"><div className="inline-flex items-center rounded-full border border-[#e0e8d9] bg-[#fbfcf8]"><button type="button" aria-label="Decrease quantity" onClick={() => setQuantity(item.variant_id, item.quantity - 1)} className="grid size-8 place-items-center text-[#416349]">{item.quantity === 1 ? <Trash2 size={14} /> : <Minus size={14} />}</button><span className="min-w-8 text-center text-sm font-semibold">{item.quantity}</span><button type="button" aria-label="Increase quantity" disabled={item.quantity >= item.available_stock - PUBLIC_MINIMUM_STOCK || item.quantity >= 99} onClick={() => setQuantity(item.variant_id, item.quantity + 1)} className="grid size-8 place-items-center text-[#416349] disabled:opacity-40"><Plus size={14} /></button></div><button type="button" onClick={() => remove(item.variant_id)} className="text-xs font-semibold text-[#8b665b] hover:text-red-700">Remove</button></div>
          </div><p className="hidden shrink-0 pt-1 text-sm font-bold text-[#244d2e] sm:block">{money(item.unit_price * item.quantity)}</p>
        </article>)}</section>
        <form onSubmit={startPayment} className="rounded-3xl border border-[#e1e8d9] bg-white p-5 shadow-[0_12px_32px_rgba(24,62,31,.07)] sm:p-6">
          <h2 className="font-heading text-xl font-semibold">Delivery details</h2><p className="mt-1 text-xs leading-5 text-[#72806e]">No account needed. We’ll use these details to deliver your order.</p>
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</p>}{notice && <p role="status" className="mt-4 rounded-xl border border-[#d5e8c6] bg-[#f3f9ed] p-3 text-xs text-[#326a31]">{notice}</p>}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">{([ ["name","Full name","text",true], ["phone","Mobile number","tel",true], ["email","Email address","email",true], ["pincode","PIN code","text",true], ["address_line","House / street address","text",true], ["landmark","Landmark (optional)","text",false], ["city","City","text",true], ["state","State","text",true] ] as const).map(([key,label,type,required]) => <label key={key} className={`text-xs font-semibold text-[#526552] ${key === "address_line" ? "sm:col-span-2" : ""}`}>{label}<input required={required} type={type} value={form[key]} onChange={(e) => setForm((v) => ({ ...v, [key]: e.target.value }))} autoComplete={key === "address_line" ? "street-address" : key === "name" ? "name" : key === "phone" ? "tel" : key} maxLength={key === "pincode" ? 6 : 180} pattern={key === "pincode" ? "[0-9]{6}" : undefined} className="mt-1.5 min-h-11 w-full rounded-xl border border-[#dce5d7] bg-[#fdfefb] px-3.5 text-sm outline-none focus:border-[#82b75a] focus:ring-4 focus:ring-[#82b75a]/10" /></label>)}</div>
          <label className="mt-3 block text-xs font-semibold text-[#526552]">Coupon code (optional)<input value={coupon} onChange={(e) => { setCoupon(e.target.value); }} placeholder="Enter code" className="mt-1.5 min-h-11 w-full rounded-xl border border-[#dce5d7] bg-[#fdfefb] px-3.5 text-sm outline-none focus:border-[#82b75a]" /></label>
          <div className="mt-5 space-y-2 border-t border-[#e8ede2] pt-4 text-sm"><div className="flex justify-between text-[#657365]"><span>Items subtotal</span><span>{money(buyNowVariant ? checkoutSubtotal : subtotal)}</span></div><p className="text-[11px] text-[#849080]">Delivery, valid offers and tax (if enabled) are calculated securely before payment.</p><div className="flex justify-between border-t border-[#e8ede2] pt-3 font-bold text-[#183e27]"><span>Pay securely</span><span>Razorpay</span></div></div>
          <button type="submit" disabled={busy} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#4abd00] px-5 text-sm font-extrabold text-[#173b25] shadow-[0_8px_20px_rgba(74,189,0,.2)] transition hover:-translate-y-0.5 hover:bg-[#41ad00] disabled:cursor-wait disabled:opacity-60">{busy ? "Opening secure payment…" : "Continue to secure payment"} <ArrowRight size={16} /></button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-[#7d8978]"><ShieldCheck size={13} className="text-[#4a8a38]" /> Payment is processed securely by Razorpay.</p>
        </form>
      </div>}
    </div>
  </main><Footer /></>;
}
