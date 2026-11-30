-- Keep a timestamped history of order status changes for the customer tracking page.
create table if not exists public.order_status_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists order_status_events_order_time_idx
  on public.order_status_events(order_id, created_at desc);

alter table public.order_status_events enable row level security;
revoke all on public.order_status_events from public, anon, authenticated;

create or replace function public.log_order_status_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_events(order_id, status)
    values (new.id, new.order_status);
  elsif new.order_status is distinct from old.order_status then
    insert into public.order_status_events(order_id, status)
    values (new.id, new.order_status);
  end if;
  return new;
end;
$$;

revoke all on function public.log_order_status_event() from public, anon, authenticated;
drop trigger if exists orders_log_status_event on public.orders;
create trigger orders_log_status_event
after insert or update of order_status on public.orders
for each row execute function public.log_order_status_event();

-- Keep customer identity protected by requiring both the order number and checkout phone.
create or replace function public.track_commerce_order(_order_number text, _phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders%rowtype;
  items jsonb;
  updates jsonb;
  normalized_phone text;
begin
  normalized_phone := regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g');
  if length(normalized_phone) not between 10 and 15 then return null; end if;

  select * into o
  from public.orders
  where order_number = upper(trim(_order_number))
    and customer_phone = normalized_phone;
  if not found then return null; end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'product_name', product_name,
    'pack_size', pack_size,
    'quantity', quantity,
    'image_url', image_url
  ) order by created_at), '[]'::jsonb)
  into items
  from public.order_items
  where order_id = o.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'status', status,
    'created_at', created_at
  ) order by created_at), '[]'::jsonb)
  into updates
  from public.order_status_events
  where order_id = o.id;

  return jsonb_build_object(
    'order_number', o.order_number,
    'order_status', o.order_status,
    'payment_status', o.payment_status,
    'total', o.total,
    'currency', o.currency,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'customer_name', o.customer_name,
    'customer_phone', o.customer_phone,
    'customer_email', o.customer_email,
    'address_line', o.address_line,
    'landmark', o.landmark,
    'city', o.city,
    'state', o.state,
    'pincode', o.pincode,
    'courier_name', o.courier_name,
    'courier_phone', o.courier_phone,
    'tracking_number', o.tracking_number,
    'tracking_url', o.tracking_url,
    'items', items,
    'status_updates', updates
  );
end;
$$;

revoke all on function public.track_commerce_order(text, text) from public, anon, authenticated;
grant execute on function public.track_commerce_order(text, text) to service_role;
