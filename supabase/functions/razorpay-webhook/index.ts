import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const headers = { ...corsHeaders, "Content-Type": "application/json" };
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function hmac(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}
function safeEqual(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i=0;i<a.length;i++) d |= a.charCodeAt(i)^b.charCodeAt(i); return d === 0; }
Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  const secret = Deno.env.get("RAZORPAY_WEBHOOK_SECRET");
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !url || !serviceKey) return Response.json({ error: "Webhook is not configured" }, { status: 503, headers });
  const raw = await request.text();
  if (!safeEqual(await hmac(secret, raw), signature)) return Response.json({ error: "Invalid webhook signature" }, { status: 401, headers });
  try {
    const event = JSON.parse(raw);
    if (!new Set(["order.paid", "payment.captured"]).has(event.event)) return Response.json({ received: true }, { headers });
    const razorpayOrderId = event.payload?.payment?.entity?.order_id ?? event.payload?.order?.entity?.id;
    const paymentId = event.payload?.payment?.entity?.id;
    if (!razorpayOrderId || !paymentId) return Response.json({ received: true }, { headers });
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: order } = await db.from("orders").select("id").eq("razorpay_order_id", razorpayOrderId).maybeSingle();
    if (!order) return Response.json({ received: true }, { headers });
    const { error } = await db.rpc("complete_commerce_order", { _order_id: order.id, _payment_id: paymentId });
    if (error) return Response.json({ error: error.message }, { status: 500, headers });
    return Response.json({ received: true }, { headers });
  } catch (error) {
    console.error("razorpay-webhook failed", error);
    return Response.json({ error: "Webhook processing failed" }, { status: 500, headers });
  }
});
