import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, MapPin, Minus, Plus, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { motion } from "framer-motion";
import Navbar from "../components/layout/Navbar";
import TopBar from "../components/layout/TopBar";
import Footer from "../components/layout/Footer";
import { useCart } from "../components/cart/CartContext";
import { supabase } from "../lib/supabase";
import { saveOrderReference } from "../lib/orderHistory";
import { PUBLIC_MINIMUM_STOCK } from "../lib/inventory";

const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
async function functionErrorMessage(error: unknown, fallback: string) {
  if (!error || typeof error !== "object") return fallback;
  const candidate = error as { message?: string; context?: unknown };
  type ResponseLike = { json?: () => Promise<unknown>; text?: () => Promise<string> };
  const context = candidate.context as (ResponseLike & { clone?: () => ResponseLike }) | undefined;
  if (context) {
    try {
      const response = typeof context.clone === "function" ? context.clone() : context;
      if (typeof response.json === "function") {
        const body = await response.json() as { error?: string; message?: string };
        if (body?.error) return body.error;
        if (body?.message) return body.message;
      } else if (typeof response.text === "function") {
        const body = await response.text();
        if (body) return body;
      }
    } catch { /* Fall back to the SDK message if the edge response is not JSON. */ }
  }
  return candidate.message || fallback;
}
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
type CheckoutRule = { shipping_fee: number; free_shipping_threshold: number | null; gst_enabled: boolean; gst_rate: number };
type CheckoutOffer = { id: string; name: string; code: string | null; scope: "product" | "cart" | "shipping"; product_id: string | null; discount_type: "percent" | "fixed" | "free_shipping"; discount_value: number; minimum_order_amount: number; maximum_discount: number | null; starts_at: string | null; ends_at: string | null; is_active: boolean };
type OrderSuccess = { orderNumber: string; savedAmount: number; deliveryAddress: string };
export default function CartPage() {
  const { items, setQuantity, remove, clear, pendingOrderId, setPendingOrderId, directItem, clearBuyNow } = useCart();
  const [searchParams] = useSearchParams();
  const buyNowVariant = searchParams.get("buy_now");
  const checkoutItems = buyNowVariant ? (directItem?.variant_id === buyNowVariant ? [directItem] : items.filter((item) => item.variant_id === buyNowVariant)) : items;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CheckoutDetails>({ name: "", phone: "", email: "", address_line: "", landmark: "", city: "", state: "", pincode: "" });
  const [coupon, setCoupon] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [orderSuccess, setOrderSuccess] = useState<OrderSuccess | null>(null);
  useEffect(() => {
    if (!orderSuccess) return;
    const timer = window.setTimeout(() => {
      navigate(`/orders?order_number=${encodeURIComponent(orderSuccess.orderNumber)}`, { replace: true });
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [orderSuccess, navigate]);
  const pricingQuery = useQuery({
    queryKey: ["checkout-rules"],
    enabled: Boolean(supabase && checkoutItems.length),
    queryFn: async () => {
      if (!supabase) throw new Error("Checkout settings are unavailable.");
      const [settingsResult, offersResult] = await Promise.all([
        supabase.from("commerce_settings").select("shipping_fee,free_shipping_threshold,gst_enabled,gst_rate").eq("id", true).maybeSingle(),
        supabase.from("promotions").select("id,name,code,scope,product_id,discount_type,discount_value,minimum_order_amount,maximum_discount,starts_at,ends_at,is_active").eq("is_active", true),
      ]);
      if (settingsResult.error) throw settingsResult.error;
      if (offersResult.error) throw offersResult.error;
      return {
        settings: (settingsResult.data ?? { shipping_fee: 0, free_shipping_threshold: null, gst_enabled: false, gst_rate: 0 }) as CheckoutRule,
        offers: (offersResult.data ?? []) as CheckoutOffer[],
        fetchedAt: Date.now(),
      };
    },
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const pricing = useMemo(() => {
    const now = pricingQuery.data?.fetchedAt ?? Date.now();
    const settings = pricingQuery.data?.settings;
    const offers = (pricingQuery.data?.offers ?? []).filter((offer) => (!offer.starts_at || new Date(offer.starts_at).getTime() <= now) && (!offer.ends_at || new Date(offer.ends_at).getTime() >= now));
    const baseSubtotal = checkoutItems.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
    let productDiscount = 0;
    for (const item of checkoutItems) {
      const promos = offers.filter((offer) => offer.scope === "product" && !offer.code && offer.product_id === item.product_id);
      const amountFor = (offer: CheckoutOffer) => Math.min(item.unit_price, offer.discount_type === "percent" ? item.unit_price * Number(offer.discount_value) / 100 : Number(offer.discount_value), offer.maximum_discount == null ? item.unit_price : Number(offer.maximum_discount));
      const best = promos.reduce((max, offer) => Math.max(max, amountFor(offer)), 0);
      productDiscount += best * item.quantity;
    }
    const discountedSubtotal = Math.max(0, baseSubtotal - productDiscount);
    const code = coupon.trim().toUpperCase();
    const couponOffer = code ? offers.find((offer) => offer.code?.toUpperCase() === code && (offer.scope === "cart" || offer.scope === "shipping") && Number(offer.minimum_order_amount) <= discountedSubtotal) : undefined;
    const couponInvalid = Boolean(code && !couponOffer);
    let cartDiscount = 0;
    let appliedOfferName = "";
    if (couponOffer?.scope === "cart") {
      const amount = couponOffer.discount_type === "percent" ? discountedSubtotal * Number(couponOffer.discount_value) / 100 : Number(couponOffer.discount_value);
      cartDiscount = Math.min(discountedSubtotal, amount, couponOffer.maximum_discount == null ? discountedSubtotal : Number(couponOffer.maximum_discount));
      appliedOfferName = couponOffer.name;
    } else if (!code) {
      const automatic = offers.filter((offer) => offer.scope === "cart" && !offer.code && Number(offer.minimum_order_amount) <= discountedSubtotal);
      const best = automatic.reduce<{ offer: CheckoutOffer; amount: number } | null>((current, offer) => {
        const amount = Math.min(discountedSubtotal, offer.discount_type === "percent" ? discountedSubtotal * Number(offer.discount_value) / 100 : Number(offer.discount_value), offer.maximum_discount == null ? discountedSubtotal : Number(offer.maximum_discount));
        return !current || amount > current.amount ? { offer, amount } : current;
      }, null);
      if (best) { cartDiscount = best.amount; appliedOfferName = best.offer.name; }
    }
    const thresholdMet = Number(settings?.free_shipping_threshold ?? 0) > 0 && discountedSubtotal >= Number(settings?.free_shipping_threshold);
    const automaticShipping = !code && offers.some((offer) => offer.scope === "shipping" && !offer.code && Number(offer.minimum_order_amount) <= discountedSubtotal);
    const freeShipping = thresholdMet || automaticShipping || couponOffer?.scope === "shipping";
    const shippingFee = freeShipping ? 0 : Number(settings?.shipping_fee ?? 0);
    const taxBase = Math.max(0, discountedSubtotal - cartDiscount);
    const tax = settings?.gst_enabled ? Math.round(taxBase * Number(settings.gst_rate)) / 100 : 0;
    const total = Math.max(0, Math.round((taxBase + shippingFee + tax) * 100) / 100);
    return { baseSubtotal, productDiscount, discountedSubtotal, cartDiscount, shippingFee, tax, total, freeShipping, couponInvalid, appliedOfferName, gstEnabled: Boolean(settings?.gst_enabled), gstRate: Number(settings?.gst_rate ?? 0) };
  }, [checkoutItems, coupon, pricingQuery.data]);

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
      if (createError || data?.error) throw new Error(data?.error ?? await functionErrorMessage(createError, "Could not create payment order."));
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
            if (verifyError || verified?.error) throw new Error(verified?.error ?? await functionErrorMessage(verifyError, "Could not verify payment."));
            saveOrderReference(verified.order_number, form.phone);
            // Refresh inventory in the background so the success animation appears immediately.
            void queryClient.invalidateQueries({ queryKey: ["products"] });
            if (buyNowVariant) { remove(buyNowVariant); clearBuyNow(); } else clear();
            setPendingOrderId(null);
            setOrderSuccess({
              orderNumber: verified.order_number,
              savedAmount: pricing.productDiscount + pricing.cartDiscount,
              deliveryAddress: [form.address_line, form.landmark, form.city, form.state, form.pincode]
                .map((part) => part.trim())
                .filter(Boolean)
                .join(", "),
            });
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

  if (orderSuccess) {
    return <main className="relative grid min-h-screen overflow-hidden bg-[#fffefa] px-5 py-12 font-body text-[#173b25]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.span className="absolute left-[18%] top-[22%] size-2 rounded-full bg-[#9ee7c7]" animate={{ y: [0, -18, 0], opacity: [0.25, 1, 0.25] }} transition={{ duration: 2.2, repeat: Infinity }} />
        <motion.span className="absolute right-[20%] top-[30%] size-3 rounded-full bg-[#c4edaa]" animate={{ y: [0, 16, 0], opacity: [0.2, 1, 0.2] }} transition={{ duration: 2.6, repeat: Infinity, delay: 0.3 }} />
        <motion.span className="absolute bottom-[24%] left-[27%] size-2 rounded-full bg-[#d8ef9b]" animate={{ y: [0, -14, 0], opacity: [0.2, 1, 0.2] }} transition={{ duration: 2.4, repeat: Infinity, delay: 0.6 }} />
        <motion.span className="absolute bottom-[29%] right-[25%] size-2.5 rounded-full bg-[#a6e8cf]" animate={{ y: [0, 18, 0], opacity: [0.2, 1, 0.2] }} transition={{ duration: 2.8, repeat: Infinity, delay: 0.9 }} />
      </div>
      <section className="relative z-10 mx-auto flex w-full max-w-xl flex-col items-center justify-center text-center">
        <motion.div
          initial={{ scale: 0.35, rotate: -18, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 190, damping: 14, delay: 0.04 }}
          className="relative grid size-36 place-items-center rounded-[2.25rem] bg-[#d8f7ec] shadow-[0_18px_55px_rgba(11,163,113,.18)] sm:size-44"
        >
          <motion.div initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ delay: 0.1, type: "spring", stiffness: 180 }} className="grid size-28 place-items-center rounded-full border-[5px] border-white bg-[#0aa879] text-white shadow-inner sm:size-36">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="size-16 sm:size-20">
              <motion.path d="M4.5 12.5 9.5 17 20 6.5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.18 }} />
            </svg>
          </motion.div>
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.2, type: "spring" }} className="absolute -right-2 top-2 grid size-10 place-items-center rounded-full bg-[#f0f8d9] text-[#6d9a24] shadow-sm"><Sparkles size={19} /></motion.span>
        </motion.div>
        <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.12, duration: 0.28 }}>
          <p className="mt-9 text-xs font-bold uppercase tracking-[.2em] text-[#6b9c52]">Payment confirmed</p>
          <h1 className="mt-2 font-heading text-3xl font-bold text-[#0aa879] sm:text-4xl">Order successful!</h1>
          {orderSuccess.savedAmount > 0 && <p className="mt-2 text-base text-[#66736b] sm:text-lg">You saved <strong className="text-[#263c30]">{money(orderSuccess.savedAmount)}</strong> with this order</p>}
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#f3f8ed] px-4 py-2 text-xs font-semibold text-[#49654d]">Order #{orderSuccess.orderNumber}</p>
        </motion.div>
        <motion.div initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.3 }} className="mt-14 flex max-w-full items-start gap-2 text-left text-sm leading-6 text-[#778078] sm:mt-20">
          <MapPin size={19} className="mt-1 shrink-0 text-[#314b39]" />
          <span className="line-clamp-2">Delivering to {orderSuccess.deliveryAddress}</span>
        </motion.div>
        <p className="mt-8 text-xs text-[#9aa39b]">Taking you to your order details…</p>
        <button type="button" onClick={() => navigate(`/orders?order_number=${encodeURIComponent(orderSuccess.orderNumber)}`, { replace: true })} className="mt-3 rounded-full px-4 py-2 text-sm font-bold text-[#2f7b3d] hover:bg-[#f1f7ec]">View order now</button>
      </section>
    </main>;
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
          <label className="mt-3 block text-xs font-semibold text-[#526552]">Coupon code (optional)<input value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); }} placeholder="Enter code" autoCapitalize="characters" className="mt-1.5 min-h-11 w-full rounded-xl border border-[#dce5d7] bg-[#fdfefb] px-3.5 text-sm uppercase outline-none focus:border-[#82b75a]" />
            {pricing.couponInvalid && <span className="mt-1.5 block font-normal text-red-700">This coupon is invalid, inactive, or its minimum cart value has not been met.</span>}
            {!pricing.couponInvalid && coupon.trim() && pricingQuery.data && pricing.appliedOfferName && <span className="mt-1.5 block font-normal text-[#397d2d]">{pricing.appliedOfferName} applied.</span>}
          </label>
          <div className="mt-5 space-y-2 border-t border-[#e8ede2] pt-4 text-sm">
            <div className="flex justify-between text-[#657365]"><span>Items subtotal</span><span>{money(pricing.baseSubtotal)}</span></div>
            {pricing.productDiscount > 0 && <div className="flex justify-between text-[#397d2d]"><span>Product offers</span><span>−{money(pricing.productDiscount)}</span></div>}
            {pricing.cartDiscount > 0 && <div className="flex justify-between text-[#397d2d]"><span>{pricing.appliedOfferName || "Coupon discount"}</span><span>−{money(pricing.cartDiscount)}</span></div>}
            <div className="flex justify-between text-[#657365]"><span>Delivery</span><span>{pricing.freeShipping ? <span className="font-semibold text-[#397d2d]">Free</span> : money(pricing.shippingFee)}</span></div>
            {pricing.gstEnabled && <div className="flex justify-between text-[#657365]"><span>GST ({pricing.gstRate}%)</span><span>{money(pricing.tax)}</span></div>}
            {pricingQuery.isLoading && <p className="rounded-lg bg-[#f5f8ef] px-3 py-2 text-[11px] text-[#657365]">Loading current delivery, offers and GST settings…</p>}
            {pricingQuery.isError && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">Current checkout rules could not be loaded. The final total will be verified before payment.</p>}
            {pricingQuery.data && <div className="flex justify-between border-t border-[#e8ede2] pt-3 text-base font-extrabold text-[#183e27]"><span>Estimated total</span><span>{money(pricing.total)}</span></div>}
            <p className="text-[11px] leading-5 text-[#849080]">Current delivery charges, eligible offers and GST are included above. The server verifies the final amount before payment.</p>
          </div>
          <button type="submit" disabled={busy} className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#4abd00] px-5 text-sm font-extrabold text-[#173b25] shadow-[0_8px_20px_rgba(74,189,0,.2)] transition hover:-translate-y-0.5 hover:bg-[#41ad00] disabled:cursor-wait disabled:opacity-60">{busy ? "Opening secure payment…" : "Continue to secure payment"} <ArrowRight size={16} /></button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-[#7d8978]"><ShieldCheck size={13} className="text-[#4a8a38]" /> Payment is processed securely by Razorpay.</p>
        </form>
      </div>}
    </div>
  </main><Footer /></>;
}
