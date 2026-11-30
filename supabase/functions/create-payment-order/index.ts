import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const headers = { ...corsHeaders, "Content-Type": "application/json" };
const fail = (message: string, status = 400) => Response.json({ error: message }, { status, headers });
const normalizePhone = (value: unknown) => String(value ?? "").replace(/\D/g, "");

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return fail("Method not allowed", 405);
  try {
    const body = await request.json();
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const keyId = Deno.env.get("RAZORPAY_KEY_ID");
    const keySecret = Deno.env.get("RAZORPAY_KEY_SECRET");
    if (!supabaseUrl || !serviceKey || !keyId || !keySecret) return fail("Payment service is not configured", 503);
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    let order: { id: string; order_number: string; total: number; currency: string; reserved_until?: string };

    if (body.order_id) {
      const { data, error } = await db.from("orders").select("id,order_number,total,currency,razorpay_order_id,customer_phone,order_status,payment_status,reserved_until")
        .eq("id", body.order_id).maybeSingle();
      if (error || !data || data.payment_status !== "pending" || data.order_status !== "payment_pending" || normalizePhone(data.customer_phone) !== normalizePhone(body.customer?.phone)) return fail("This payment session has expired. Please start checkout again.", 409);
      if (new Date(data.reserved_until).getTime() < Date.now()) return fail("This payment session has expired. Please start checkout again.", 409);
      if (data.razorpay_order_id) {
        return Response.json({ key_id: keyId, razorpay_order_id: data.razorpay_order_id, order_id: data.id, order_number: data.order_number, amount: Math.round(Number(data.total) * 100), currency: data.currency }, { headers });
      }
      order = data;
    } else {
      const { data, error } = await db.rpc("create_commerce_order", {
        _items: body.items,
        _customer: body.customer,
        _coupon: body.coupon_code ?? null,
      });
      if (error) return fail(error.message, 400);
      order = data as typeof order;
    }

    const amountPaise = Math.round(Number(order.total) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) return fail("Order total must be at least ₹1", 400);
    const receipt = String(order.order_number).slice(0, 40);
    const razorpayResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes: { saveeco_order_id: order.id } }),
    });
    const razorpayOrder = await razorpayResponse.json();
    if (!razorpayResponse.ok) {
      await db.rpc("release_commerce_order", { _order_id: order.id, _reason: "failed" });
      return fail(razorpayOrder.error?.description ?? "Razorpay could not create the payment order", 502);
    }
    const { error: saveError } = await db.from("orders").update({ razorpay_order_id: razorpayOrder.id }).eq("id", order.id);
    if (saveError) return fail("Payment order was created, but could not be linked to the Save Eco order", 500);
    return Response.json({ key_id: keyId, razorpay_order_id: razorpayOrder.id, order_id: order.id, order_number: order.order_number, amount: amountPaise, currency: "INR" }, { headers });
  } catch (error) {
    console.error("create-payment-order failed", error);
    return fail("Unable to start payment. Please try again.", 500);
  }
});
