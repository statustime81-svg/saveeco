import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, CircleHelp, PackageCheck, Plus, ReceiptText, Settings2, Tag, Trash2, Truck } from "lucide-react";
import { supabase } from "../../lib/supabase";

type Config = { id: boolean; shipping_fee: number; free_shipping_threshold: number | null; gst_enabled: boolean; gst_rate: number };
type Offer = { id: string; name: string; code: string | null; scope: "product" | "cart" | "shipping"; product_id: string | null; discount_type: "percent" | "fixed" | "free_shipping"; discount_value: number; minimum_order_amount: number; maximum_discount: number | null; starts_at: string | null; ends_at: string | null; is_active: boolean };
type OfferDraft = { name: string; code: string; scope: "product" | "cart" | "shipping"; discount_type: "percent" | "fixed"; discount_value: string; minimum_order_amount: string; maximum_discount: string; product_id: string; is_active: boolean };
const defaultOffer: OfferDraft = { name: "", code: "", scope: "cart", discount_type: "percent", discount_value: "", minimum_order_amount: "0", maximum_discount: "", product_id: "", is_active: false };
const defaultConfig: Config = { id: true, shipping_fee: 0, free_shipping_threshold: null, gst_enabled: false, gst_rate: 0 };
const inputClass = "mt-1.5 h-11 w-full rounded-xl border border-[#dce5d7] bg-white px-3.5 text-sm text-[#193c28] outline-none transition focus:border-[#82b75a] focus:ring-4 focus:ring-[#82b75a]/10 disabled:bg-[#f3f6ef] disabled:text-[#98a294]";
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);

export default function AdminCommerce() {
  const [config, setConfig] = useState<Config>(defaultConfig);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [products, setProducts] = useState<{ id: string; name_en: string }[]>([]);
  const [draft, setDraft] = useState<OfferDraft>(defaultOffer);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!supabase) { setError("Supabase is not configured."); setLoading(false); return; }
    setError("");
    const [settingsResult, offersResult, productsResult] = await Promise.all([
      supabase.from("commerce_settings").select("*").eq("id", true).maybeSingle(),
      supabase.from("promotions").select("*").order("created_at", { ascending: false }),
      supabase.from("products").select("id,name_en").order("name_en"),
    ]);
    const loadError = settingsResult.error ?? offersResult.error ?? productsResult.error;
    if (loadError) setError(loadError.message);
    if (settingsResult.data) setConfig(settingsResult.data as Config);
    if (offersResult.data) setOffers(offersResult.data as Offer[]);
    if (productsResult.data) setProducts(productsResult.data as { id: string; name_en: string }[]);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setError(""); setSaved("");
    const { error: saveError } = await supabase.from("commerce_settings").upsert({ ...config, id: true });
    if (saveError) setError(saveError.message);
    else { setSaved("Checkout settings saved. Customers will see the new charges at checkout."); window.setTimeout(() => setSaved(""), 4000); }
  }

  async function addOffer(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setError("");
    if (draft.scope === "shipping" && !draft.code.trim()) { setError("Add a coupon code for free-delivery offers. Automatic free delivery is set with the checkout threshold above."); return; }
    const row = {
      name: draft.name.trim(),
      code: draft.scope !== "product" && draft.code.trim() ? draft.code.trim().toUpperCase() : null,
      scope: draft.scope,
      product_id: draft.scope === "product" ? draft.product_id : null,
      discount_type: draft.scope === "shipping" ? "free_shipping" : draft.discount_type,
      discount_value: draft.scope === "shipping" ? 0 : Number(draft.discount_value),
      minimum_order_amount: Number(draft.minimum_order_amount || 0),
      maximum_discount: draft.maximum_discount ? Number(draft.maximum_discount) : null,
      is_active: draft.is_active,
    };
    const { error: insertError } = await supabase.from("promotions").insert(row);
    if (insertError) setError(insertError.code === "23505" ? "That coupon code already exists. Choose a different code." : insertError.message);
    else { setDraft(defaultOffer); await load(); }
  }

  async function toggleOffer(offer: Offer) {
    if (!supabase) return;
    const { error: updateError } = await supabase.from("promotions").update({ is_active: !offer.is_active }).eq("id", offer.id);
    if (updateError) setError(updateError.message); else await load();
  }

  async function deleteOffer(id: string) {
    if (!supabase || !window.confirm("Delete this offer? This cannot be undone.")) return;
    const { error: deleteError } = await supabase.from("promotions").delete().eq("id", id);
    if (deleteError) setError(deleteError.message); else await load();
  }

  const activeOffers = offers.filter((offer) => offer.is_active).length;
  const setDraftField = <K extends keyof OfferDraft>(key: K, value: OfferDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[.65rem] font-bold uppercase tracking-[.18em] text-[#72934e]">Store configuration</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold text-[#153b25] sm:text-4xl">Delivery, tax & offers</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718071]">Set checkout charges and promotions here. Changes are read on the customer checkout page and totals are recalculated securely before payment.</p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#dce5d7] bg-white px-4 text-sm font-semibold text-[#315c38] hover:bg-[#f6f9f2]">Refresh settings</button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {saved && <p role="status" className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800"><Check size={17} className="mt-0.5 shrink-0" />{saved}</p>}
      {loading && <p className="text-sm text-[#718071]">Loading store settings…</p>}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-2xl border border-[#e2e9da] bg-white p-4"><span className="grid size-10 place-items-center rounded-xl bg-[#eff8e7] text-[#398e17]"><Truck size={19} /></span><div><p className="text-xs text-[#718071]">Delivery fee</p><p className="font-semibold text-[#183e27]">{money(Number(config.shipping_fee) || 0)}</p></div></div>
        <div className="flex items-center gap-3 rounded-2xl border border-[#e2e9da] bg-white p-4"><span className="grid size-10 place-items-center rounded-xl bg-[#eff8e7] text-[#398e17]"><ReceiptText size={19} /></span><div><p className="text-xs text-[#718071]">GST at checkout</p><p className="font-semibold text-[#183e27]">{config.gst_enabled ? `${config.gst_rate}% enabled` : "Disabled"}</p></div></div>
        <div className="flex items-center gap-3 rounded-2xl border border-[#e2e9da] bg-white p-4"><span className="grid size-10 place-items-center rounded-xl bg-[#eff8e7] text-[#398e17]"><Tag size={19} /></span><div><p className="text-xs text-[#718071]">Active offers</p><p className="font-semibold text-[#183e27]">{activeOffers} of {offers.length}</p></div></div>
      </section>

      <form onSubmit={saveSettings} className="rounded-2xl border border-[#e2e9da] bg-white p-5 shadow-[0_8px_24px_rgba(20,59,32,.035)] sm:p-6">
        <div className="mb-5 flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eff8e7] text-[#398e17]"><Settings2 size={19} /></span><div><h2 className="font-heading text-xl font-semibold text-[#153b25]">Checkout settings</h2><p className="mt-1 text-xs leading-5 text-[#718071]">These values apply to each new order. Existing orders keep their saved totals.</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-[#536451]">Delivery fee (₹)<input className={inputClass} type="number" min="0" step="0.01" value={config.shipping_fee} onChange={(event) => setConfig((current) => ({ ...current, shipping_fee: Number(event.target.value) }))} /><span className="mt-1 block font-normal text-[#879184]">Charged unless the order meets free delivery or an offer applies.</span></label>
          <label className="text-xs font-semibold text-[#536451]">Free delivery above (₹)<input className={inputClass} type="number" min="0" step="0.01" placeholder="Leave blank to disable" value={Number(config.free_shipping_threshold) > 0 ? config.free_shipping_threshold ?? "" : ""} onChange={(event) => setConfig((current) => ({ ...current, free_shipping_threshold: event.target.value && Number(event.target.value) > 0 ? Number(event.target.value) : null }))} /><span className="mt-1 block font-normal text-[#879184]">Optional minimum cart amount. Leave blank to disable.</span></label>
          <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#e0e8d9] bg-[#fbfcf8] px-3.5 text-sm font-semibold text-[#244d2e] sm:col-span-2"><input className="size-4 accent-[#398e17]" type="checkbox" checked={config.gst_enabled} onChange={(event) => setConfig((current) => ({ ...current, gst_enabled: event.target.checked }))} /><span>Charge GST at checkout</span><span className="ml-auto rounded-full bg-[#f1f5ec] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#718071]">{config.gst_enabled ? "On" : "Off"}</span></label>
          <label className="text-xs font-semibold text-[#536451]">GST rate (%)<input className={inputClass} type="number" min="0" max="100" step="0.01" disabled={!config.gst_enabled} value={config.gst_rate} onChange={(event) => setConfig((current) => ({ ...current, gst_rate: Number(event.target.value) }))} /><span className="mt-1 block font-normal text-[#879184]">GST is calculated on discounted product subtotal.</span></label>
          <div className="flex items-end"><button disabled={loading} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#4abd00] px-5 text-sm font-bold text-[#173b25] transition hover:bg-[#41ad00] disabled:opacity-50 sm:w-auto"><Check size={16} />Save checkout settings</button></div>
        </div>
      </form>

      <section className="rounded-2xl border border-[#e2e9da] bg-white p-5 shadow-[0_8px_24px_rgba(20,59,32,.035)] sm:p-6">
        <div className="mb-5 flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eff8e7] text-[#398e17]"><Tag size={19} /></span><div><h2 className="font-heading text-xl font-semibold text-[#153b25]">Create an offer</h2><p className="mt-1 text-xs leading-5 text-[#718071]">Add a coupon code for customer-entered offers. Leave it blank for automatic product or cart discounts. Free delivery can be automatic through the threshold above.</p></div></div>
        <form onSubmit={addOffer} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-semibold text-[#536451]">Offer name<input required className={inputClass} value={draft.name} onChange={(event) => setDraftField("name", event.target.value)} placeholder="For example, Welcome offer" /></label>
          {draft.scope !== "product" ? <label className="text-xs font-semibold text-[#536451]">Coupon code {draft.scope === "shipping" ? <span className="text-red-700">(required)</span> : <span className="font-normal text-[#879184]">(optional)</span>}<input required={draft.scope === "shipping"} className={`${inputClass} uppercase`} value={draft.code} onChange={(event) => setDraftField("code", event.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="SAVE10" autoCapitalize="characters" /></label> : <label className="text-xs font-semibold text-[#536451]">Product<select required className={inputClass} value={draft.product_id} onChange={(event) => setDraftField("product_id", event.target.value)}><option value="">Choose a product</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name_en}</option>)}</select></label>}
          <label className="text-xs font-semibold text-[#536451]">Offer applies to<select className={inputClass} value={draft.scope} onChange={(event) => setDraftField("scope", event.target.value as OfferDraft["scope"])}><option value="cart">Whole cart</option><option value="product">One product</option><option value="shipping">Delivery fee</option></select></label>
          {draft.scope !== "shipping" && <>
            <label className="text-xs font-semibold text-[#536451]">Discount type<select className={inputClass} value={draft.discount_type} onChange={(event) => setDraftField("discount_type", event.target.value as OfferDraft["discount_type"])}><option value="percent">Percentage</option><option value="fixed">Fixed amount (₹)</option></select></label>
            <label className="text-xs font-semibold text-[#536451]">Discount value<input required className={inputClass} type="number" min="0.01" step="0.01" value={draft.discount_value} onChange={(event) => setDraftField("discount_value", event.target.value)} placeholder={draft.discount_type === "percent" ? "10" : "100"} /></label>
          </>}
          <label className="text-xs font-semibold text-[#536451]">Minimum cart value (₹)<input className={inputClass} type="number" min="0" step="0.01" value={draft.minimum_order_amount} onChange={(event) => setDraftField("minimum_order_amount", event.target.value)} /></label>
          {draft.scope !== "shipping" && <label className="text-xs font-semibold text-[#536451]">Maximum discount (₹) <span className="font-normal text-[#879184]">(optional)</span><input className={inputClass} type="number" min="0" step="0.01" value={draft.maximum_discount} onChange={(event) => setDraftField("maximum_discount", event.target.value)} placeholder="No limit" /></label>}
          <label className="flex min-h-11 items-center gap-3 self-end rounded-xl border border-[#e0e8d9] px-3.5 text-sm font-semibold text-[#244d2e]"><input className="size-4 accent-[#398e17]" type="checkbox" checked={draft.is_active} onChange={(event) => setDraftField("is_active", event.target.checked)} />Activate as soon as it is created</label>
          <button className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#174b2b] px-5 text-sm font-bold text-white transition hover:bg-[#103f23] sm:col-span-2 lg:col-span-3"><Plus size={16} />Create offer</button>
        </form>
        <p className="mt-4 flex gap-2 rounded-xl bg-[#f5f8ef] p-3 text-xs leading-5 text-[#657365]"><CircleHelp size={15} className="mt-0.5 shrink-0 text-[#6f9a51]" />Automatic offers appear in checkout when eligible. Coupon offers are applied when the customer enters the matching code. The final discount and tax are recalculated securely before payment.</p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#e2e9da] bg-white shadow-[0_8px_24px_rgba(20,59,32,.035)]">
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#e7ede1] p-5"><div><h2 className="font-heading text-xl font-semibold text-[#153b25]">Your offers</h2><p className="mt-1 text-xs text-[#718071]">{offers.length} saved · {activeOffers} active on checkout</p></div><button type="button" onClick={() => void load()} aria-label="Refresh offers" className="rounded-lg border border-[#dce5d7] px-3 py-2 text-xs font-semibold text-[#315c38]">Refresh</button></div>
        {offers.length === 0 ? <div className="p-8 text-center"><PackageCheck size={28} className="mx-auto text-[#83a36c]" /><p className="mt-2 text-sm font-semibold text-[#315c38]">No offers created yet</p><p className="mt-1 text-xs text-[#718071]">Create a coupon or automatic cart offer above.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-[#f5f8ef] text-[10px] font-bold uppercase tracking-wide text-[#6d806a]"><tr><th className="p-3.5">Offer</th><th className="p-3.5">Coupon</th><th className="p-3.5">Applies to</th><th className="p-3.5">Discount</th><th className="p-3.5">Status</th><th className="p-3.5">Actions</th></tr></thead><tbody>{offers.map((offer) => <tr key={offer.id} className="border-t border-[#edf0e9] hover:bg-[#fcfdf9]"><td className="p-3.5 font-semibold text-[#183e27]">{offer.name}</td><td className="p-3.5">{offer.code ? <span className="rounded-md bg-[#f1f5ec] px-2 py-1 font-mono text-xs">{offer.code}</span> : <span className="text-[#7b8778]">Automatic</span>}</td><td className="p-3.5 capitalize">{offer.scope === "product" ? "Specific product" : offer.scope === "shipping" ? "Delivery" : "Whole cart"}</td><td className="p-3.5">{offer.discount_type === "percent" ? `${offer.discount_value}%` : offer.discount_type === "fixed" ? money(Number(offer.discount_value)) : "Free delivery"}{Number(offer.minimum_order_amount) > 0 && <span className="mt-1 block text-[11px] text-[#7b8778]">Min. {money(Number(offer.minimum_order_amount))}</span>}</td><td className="p-3.5"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${offer.is_active ? "bg-[#edf8e6] text-[#397d2d]" : "bg-[#f1f2ef] text-[#70786d]"}`}>{offer.is_active ? "Active" : "Paused"}</span></td><td className="p-3.5"><div className="flex gap-2"><button type="button" onClick={() => void toggleOffer(offer)} className="rounded-lg border border-[#dce5d7] px-3 py-1.5 text-xs font-semibold text-[#315c38]">{offer.is_active ? "Pause" : "Activate"}</button><button type="button" onClick={() => void deleteOffer(offer.id)} aria-label={`Delete ${offer.name}`} className="grid size-8 place-items-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"><Trash2 size={14} /></button></div></td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
