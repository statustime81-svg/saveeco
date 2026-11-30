import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const headers = { ...corsHeaders, "Content-Type": "application/json" };
const fail = (message: string, status = 400) => Response.json({ error: message }, { status, headers });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return fail("Method not allowed", 405);

  try {
    const body = await request.json();
    const number = String(body.order_number ?? "").trim().toUpperCase();
    const phone = String(body.phone ?? "").replace(/[^0-9]/g, "");
    if (!/^SE-[0-9]{6}-[A-F0-9]{20}$/.test(number) || phone.length < 10 || phone.length > 15) {
      return fail("Enter the order number and phone number used at checkout");
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return fail("Order tracking is not configured", 503);

    const db = createClient(url, serviceKey, { auth: { persistSession: false } });

    // Verify both identifiers before returning any customer or delivery information.
    // Reading the order row directly also avoids stale tracking RPC versions that omit address fields.
    const { data: order, error: orderError } = await db
      .from("orders")
      .select("*")
      .eq("order_number", number)
      .eq("customer_phone", phone)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return fail("Order was not found. Check the order number and checkout phone number.", 404);

    const [itemsResult, updatesResult] = await Promise.all([
      db.from("order_items")
        .select("product_name,pack_size,quantity,image_url,created_at")
        .eq("order_id", order.id)
        .order("created_at", { ascending: true }),
      db.from("order_status_events")
        .select("status,created_at")
        .eq("order_id", order.id)
        .order("created_at", { ascending: true }),
    ]);
    if (itemsResult.error) throw itemsResult.error;

    const customerNote = String(order.customer_note ?? "").trim();
    const legacyNote = String(order.notes ?? "").trim();
    const trackedOrder = {
      order_number: order.order_number,
      order_status: order.order_status,
      payment_status: order.payment_status,
      payment_method: order.payment_method ?? null,
      total: order.total,
      currency: order.currency,
      created_at: order.created_at,
      updated_at: order.updated_at,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      customer_email: order.customer_email,
      address_line: order.address_line,
      landmark: order.landmark,
      city: order.city,
      state: order.state,
      pincode: order.pincode,
      courier_name: order.courier_name,
      courier_phone: order.courier_phone,
      tracking_number: order.tracking_number,
      tracking_url: order.tracking_url,
      delivery_note: customerNote || legacyNote || null,
      items: itemsResult.data ?? [],
      status_updates: updatesResult.error ? [] : updatesResult.data ?? [],
    };

    return Response.json({ order: trackedOrder }, { headers });
  } catch (error) {
    console.error("track-order failed", error);
    return fail("Unable to look up this order", 500);
  }
});
