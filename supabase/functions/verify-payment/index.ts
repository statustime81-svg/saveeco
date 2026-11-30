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
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  try {
    const { order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature } = await request.json();
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const secret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!url || !serviceKey || !secret) return Response.json({ error: "Payment service is not configured" }, { status: 503, headers });
    if (![order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature].every((v) => typeof v === "string" && v.length > 0)) return Response.json({ error: "Payment details are incomplete" }, { status: 400, headers });
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: order, error } = await db.from("orders").select("id,order_number,razorpay_order_id,payment_status").eq("id", order_id).maybeSingle();
    if (error || !order || order.razorpay_order_id !== razorpay_order_id) return Response.json({ error: "Order does not match the payment" }, { status: 400, headers });
    const expected = await hmac(secret, `${razorpay_order_id}|${razorpay_payment_id}`);
    if (!safeEqual(expected, String(razorpay_signature))) return Response.json({ error: "Payment signature verification failed" }, { status: 400, headers });
    const { data, error: completeError } = await db.rpc("complete_commerce_order", { _order_id: order.id, _payment_id: razorpay_payment_id });
    if (completeError) return Response.json({ error: completeError.message }, { status: 409, headers });
    return Response.json({ ok: true, ...data }, { headers });
  } catch (error) {
    console.error("verify-payment failed", error);
    return Response.json({ error: "Unable to verify payment" }, { status: 500, headers });
  }
});
