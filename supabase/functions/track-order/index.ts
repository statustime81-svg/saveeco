import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const headers = { ...corsHeaders, "Content-Type": "application/json" };
Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  try {
    const { order_number, phone } = await request.json();
    const number = String(order_number ?? "").trim().toUpperCase();
    const normalizedPhone = String(phone ?? "").replace(/[^0-9]/g, "");
    if (!/^SE-[0-9]{6}-[A-F0-9]{20}$/.test(number) || normalizedPhone.length < 10 || normalizedPhone.length > 15) return Response.json({ error: "Enter the order number and phone number used at checkout" }, { status: 400, headers });
    const url = Deno.env.get("SUPABASE_URL"); const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return Response.json({ error: "Order tracking is not configured" }, { status: 503, headers });
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data, error } = await db.rpc("track_commerce_order", { _order_number: number, _phone: normalizedPhone });
    if (error) throw error;
    if (!data) return Response.json({ error: "Order was not found. Check the order number and checkout phone number." }, { status: 404, headers });
    return Response.json({ order: data }, { headers });
  } catch (error) {
    console.error("track-order failed", error);
    return Response.json({ error: "Unable to look up this order" }, { status: 500, headers });
  }
});
