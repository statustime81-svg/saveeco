-- Save Eco commerce: pack-specific pricing, stock, offers, checkout and orders.
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade,
  pack_size text not null, sku text, price numeric(12,2) not null check (price >= 0),
  stock_qty integer not null default 0 check (stock_qty >= 0), reserved_qty integer not null default 0 check (reserved_qty >= 0),
  is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(product_id, pack_size)
);
create table if not exists public.commerce_settings (
  id boolean primary key default true check (id), shipping_fee numeric(12,2) not null default 0 check (shipping_fee >= 0),
  free_shipping_threshold numeric(12,2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  gst_enabled boolean not null default false, gst_rate numeric(5,2) not null default 0 check (gst_rate between 0 and 100), updated_at timestamptz not null default now()
);
insert into public.commerce_settings(id) values(true) on conflict do nothing;
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(), name text not null, code text unique,
  scope text not null check(scope in ('product','cart','shipping')), product_id uuid references public.products(id) on delete cascade,
  discount_type text not null check(discount_type in ('percent','fixed','free_shipping')),
  discount_value numeric(12,2) not null default 0 check(discount_value >= 0), minimum_order_amount numeric(12,2) not null default 0,
  maximum_discount numeric(12,2), starts_at timestamptz, ends_at timestamptz, is_active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((scope='product' and product_id is not null) or (scope<>'product' and product_id is null)),
  check (discount_type='free_shipping' or discount_value>0)
);
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('SE-'||to_char(now(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,20))),
  customer_name text not null, customer_phone text not null, customer_email text not null, address_line text not null,
  landmark text, city text not null, state text not null, pincode text not null, currency text not null default 'INR' check(currency='INR'),
  subtotal numeric(12,2) not null default 0, discount_total numeric(12,2) not null default 0, shipping_fee numeric(12,2) not null default 0,
  tax_total numeric(12,2) not null default 0, total numeric(12,2) not null default 0, coupon_code text,
  order_status text not null default 'payment_pending' check(order_status in ('payment_pending','paid','processing','shipped','delivered','cancelled','refund_pending','refunded')),
  payment_status text not null default 'pending' check(payment_status in ('pending','paid','failed','expired','refund_pending','refunded')),
  razorpay_order_id text unique, razorpay_payment_id text, courier_name text, tracking_number text, tracking_url text, notes text,
  reserved_until timestamptz not null default(now()+interval '30 minutes'), paid_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null, product_id uuid references public.products(id) on delete set null,
  product_name text not null, pack_size text not null, image_url text, quantity integer not null check(quantity>0),
  unit_price numeric(12,2) not null, discount_amount numeric(12,2) not null default 0, line_total numeric(12,2) not null,
  created_at timestamptz not null default now()
);
create index if not exists product_variants_product_idx on public.product_variants(product_id);
create index if not exists orders_status_created_idx on public.orders(order_status,created_at desc);
create index if not exists order_items_order_idx on public.order_items(order_id);

create or replace function public.commerce_touch_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;
create trigger product_variants_touch before update on public.product_variants for each row execute procedure public.commerce_touch_updated_at();
create trigger commerce_settings_touch before update on public.commerce_settings for each row execute procedure public.commerce_touch_updated_at();
create trigger promotions_touch before update on public.promotions for each row execute procedure public.commerce_touch_updated_at();
create trigger orders_touch before update on public.orders for each row execute procedure public.commerce_touch_updated_at();

alter table public.product_variants enable row level security;
alter table public.commerce_settings enable row level security;
alter table public.promotions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
create policy "Public can view purchasable variants" on public.product_variants for select to anon,authenticated
using(is_active and exists(select 1 from public.products p where p.id=product_id and p.is_active and p.show_price and not p.is_upcoming));
create policy "Admins manage product variants" on public.product_variants for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Public can read checkout settings" on public.commerce_settings for select to anon,authenticated using(true);
create policy "Admins manage commerce settings" on public.commerce_settings for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Admins manage promotions" on public.promotions for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Admins manage orders" on public.orders for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy "Admins view order items" on public.order_items for all to authenticated using(public.is_admin()) with check(public.is_admin());

-- Backend-only order creation: prices, delivery charges, coupons and stock are recalculated here.
create or replace function public.create_commerce_order(_items jsonb,_customer jsonb,_coupon text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; v record; x record; promo public.promotions%rowtype; coupon public.promotions%rowtype;
 cfg public.commerce_settings%rowtype; q integer; base numeric(12,2); unit_discount numeric(12,2); line_total numeric(12,2);
 sub numeric(12,2):=0; product_discount numeric(12,2):=0; cart_discount numeric(12,2):=0; ship numeric(12,2):=0; tax numeric(12,2):=0; total_amt numeric(12,2):=0; code text;
begin
 if _items is null or jsonb_typeof(_items)<>'array' then raise exception 'Cart must contain item rows'; end if;
 if jsonb_array_length(_items)<1 or jsonb_array_length(_items)>100 then raise exception 'Cart is empty or too large'; end if;
 if length(trim(coalesce(_customer->>'name','')))<2 or length(regexp_replace(coalesce(_customer->>'phone',''),'[^0-9]','','g')) not between 10 and 15
 or length(trim(coalesce(_customer->>'email','')))<5 or length(trim(coalesce(_customer->>'address_line','')))<5
 or length(trim(coalesce(_customer->>'city','')))<2 or length(trim(coalesce(_customer->>'state','')))<2 or coalesce(_customer->>'pincode','') !~ '^[0-9]{6}$'
 then raise exception 'Enter valid name, mobile, email and delivery address'; end if;
 select * into cfg from public.commerce_settings where id=true;
 -- Release pending stock reservations that expired after checkout was abandoned.
 for x in select i.variant_id,i.quantity from public.order_items i join public.orders a on a.id=i.order_id where a.payment_status='pending' and a.reserved_until<now() order by a.id for update of a skip locked loop
   update public.product_variants set reserved_qty=greatest(0,reserved_qty-x.quantity) where id=x.variant_id;
 end loop;
 update public.orders set order_status='cancelled',payment_status='expired' where payment_status='pending' and reserved_until<now();
 insert into public.orders(customer_name,customer_phone,customer_email,address_line,landmark,city,state,pincode,coupon_code)
 values(trim(_customer->>'name'),regexp_replace(_customer->>'phone','[^0-9]','','g'),lower(trim(_customer->>'email')),trim(_customer->>'address_line'),nullif(trim(coalesce(_customer->>'landmark','')),''),trim(_customer->>'city'),trim(_customer->>'state'),trim(_customer->>'pincode'),nullif(upper(trim(coalesce(_coupon,''))),'')) returning * into o;
 for x in select * from jsonb_to_recordset(_items) as z(variant_id uuid,quantity integer) loop
   q:=x.quantity; if q is null or q<1 or q>99 then raise exception 'Each quantity must be between 1 and 99'; end if;
   select pv.id,pv.product_id,pv.pack_size,pv.price,pv.stock_qty,pv.reserved_qty,p.name_en,p.images,p.is_active as product_active,p.show_price,p.is_upcoming
   into v from public.product_variants pv join public.products p on p.id=pv.product_id where pv.id=x.variant_id and pv.is_active for update of pv;
   if not found or not v.product_active or not v.show_price or v.is_upcoming then raise exception 'A product is not available for purchase'; end if;
   if v.stock_qty-v.reserved_qty<q then raise exception 'Not enough stock for pack %',v.pack_size; end if;
   base:=v.price; unit_discount:=0;
   select * into promo from public.promotions p where p.is_active and p.scope='product' and p.product_id=v.product_id and p.code is null
   and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>=now())
   order by case when p.discount_type='percent' then least(base*p.discount_value/100,coalesce(p.maximum_discount,base)) else least(p.discount_value,base) end desc limit 1;
   if found then if promo.discount_type='percent' then unit_discount:=base*promo.discount_value/100; elsif promo.discount_type='fixed' then unit_discount:=promo.discount_value; end if;
     unit_discount:=least(base,unit_discount,coalesce(promo.maximum_discount,base)); end if;
   line_total:=round((base-unit_discount)*q,2); sub:=sub+line_total; product_discount:=product_discount+unit_discount*q;
   insert into public.order_items(order_id,variant_id,product_id,product_name,pack_size,image_url,quantity,unit_price,discount_amount,line_total)
   values(o.id,v.id,v.product_id,v.name_en, v.pack_size, case when jsonb_typeof(v.images)='array' and jsonb_array_length(v.images)>0 then v.images->>0 else null end,q,base,round(unit_discount*q,2),line_total);
   update public.product_variants set reserved_qty=reserved_qty+q where id=v.id;
 end loop;
 code:=nullif(upper(trim(coalesce(_coupon,''))), '');
 if code is not null then
   select * into coupon from public.promotions p where p.is_active and upper(p.code)=code and p.scope in ('cart','shipping')
   and p.minimum_order_amount<=sub and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>=now()) limit 1;
   if not found then raise exception 'Coupon is invalid or not active'; end if;
 else
   select * into coupon from public.promotions p where p.is_active and p.code is null and p.scope='cart' and p.minimum_order_amount<=sub
   and (p.starts_at is null or p.starts_at<=now()) and (p.ends_at is null or p.ends_at>=now())
   order by case when p.discount_type='percent' then sub*p.discount_value/100 else p.discount_value end desc limit 1;
 end if;
 if found and coupon.scope='cart' then
   if coupon.discount_type='percent' then cart_discount:=sub*coupon.discount_value/100; elsif coupon.discount_type='fixed' then cart_discount:=coupon.discount_value; end if;
   cart_discount:=least(sub,cart_discount,coalesce(coupon.maximum_discount,sub));
 end if;
 ship:=case when cfg.free_shipping_threshold is not null and sub>=cfg.free_shipping_threshold then 0 else cfg.shipping_fee end;
 if found and coupon.scope='shipping' and coupon.discount_type='free_shipping' then ship:=0; end if;
 if cfg.gst_enabled and cfg.gst_rate>0 then tax:=round((sub-cart_discount)*cfg.gst_rate/100,2); end if;
 total_amt:=greatest(0,round(sub-cart_discount+ship+tax,2));
 update public.orders set subtotal=sub,discount_total=product_discount+cart_discount,shipping_fee=ship,tax_total=tax,total=total_amt,
 coupon_code=code,reserved_until=now()+interval '30 minutes' where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'order_number',o.order_number,'total',o.total,'currency',o.currency,'reserved_until',o.reserved_until);
end; $$;

create or replace function public.complete_commerce_order(_order_id uuid,_payment_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; i record; n integer;
begin
 select * into o from public.orders where id=_order_id for update; if not found then raise exception 'Order not found'; end if;
 if o.payment_status='paid' then return jsonb_build_object('order_number',o.order_number,'order_status',o.order_status); end if;
 if o.payment_status<>'pending' then raise exception 'Order is no longer payable'; end if;
 for i in select variant_id,quantity from public.order_items where order_id=_order_id loop
   update public.product_variants set stock_qty=stock_qty-i.quantity,reserved_qty=greatest(0,reserved_qty-i.quantity)
   where id=i.variant_id and stock_qty>=i.quantity and reserved_qty>=i.quantity;
   get diagnostics n=row_count; if n<>1 then raise exception 'Stock changed before payment confirmation'; end if;
 end loop;
 update public.orders set order_status='paid',payment_status='paid',razorpay_payment_id=_payment_id,paid_at=now(),reserved_until=now() where id=_order_id returning * into o;
 return jsonb_build_object('order_number',o.order_number,'order_status',o.order_status);
end; $$;

create or replace function public.track_commerce_order(_order_number text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; items jsonb;
begin
 select * into o from public.orders where order_number=upper(trim(_order_number)); if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('product_name',product_name,'pack_size',pack_size,'quantity',quantity,'image_url',image_url) order by created_at),'[]'::jsonb) into items
 from public.order_items where order_id=o.id;
 -- Public tracking intentionally excludes name, phone, email and delivery address.
 return jsonb_build_object('order_number',o.order_number,'order_status',o.order_status,'payment_status',o.payment_status,'total',o.total,'currency',o.currency,
 'created_at',o.created_at,'updated_at',o.updated_at,'courier_name',o.courier_name,'tracking_number',o.tracking_number,'tracking_url',o.tracking_url,'items',items);
end; $$;
revoke all on function public.create_commerce_order(jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.create_commerce_order(jsonb,jsonb,text) to service_role;
revoke all on function public.complete_commerce_order(uuid,text) from public,anon,authenticated;
grant execute on function public.complete_commerce_order(uuid,text) to service_role;
revoke all on function public.track_commerce_order(text) from public,anon,authenticated;
grant execute on function public.track_commerce_order(text) to service_role;

-- Release an unpaid checkout's reserved stock if Razorpay cannot create its payment order.
create or replace function public.release_commerce_order(_order_id uuid,_reason text default 'failed')
returns void language plpgsql security definer set search_path='' as $$
declare i record; next_status text;
begin
 if _reason not in ('failed','expired') then raise exception 'Invalid release reason'; end if;
 for i in select oi.variant_id,oi.quantity from public.order_items oi join public.orders o on o.id=oi.order_id where oi.order_id=_order_id and o.payment_status='pending' loop
   update public.product_variants set reserved_qty=greatest(0,reserved_qty-i.quantity) where id=i.variant_id;
 end loop;
 next_status:=case when _reason='expired' then 'expired' else 'failed' end;
 update public.orders set order_status='cancelled',payment_status=next_status,reserved_until=now() where id=_order_id and payment_status='pending';
end; $$;
revoke all on function public.release_commerce_order(uuid,text) from public,anon,authenticated;
grant execute on function public.release_commerce_order(uuid,text) to service_role;

-- Keep the legacy display list in sync for existing product cards while commerce uses variants.
create or replace function public.sync_product_pack_sizes()
returns trigger language plpgsql security definer set search_path='' as $$
declare target_id uuid;
begin
 target_id:=coalesce(new.product_id,old.product_id);
 update public.products p set pack_sizes=coalesce((select jsonb_agg(v.pack_size order by v.created_at,v.pack_size) from public.product_variants v where v.product_id=target_id and v.is_active),'[]'::jsonb) where p.id=target_id;
 if tg_op='UPDATE' and old.product_id is distinct from new.product_id then
   update public.products p set pack_sizes=coalesce((select jsonb_agg(v.pack_size order by v.created_at,v.pack_size) from public.product_variants v where v.product_id=old.product_id and v.is_active),'[]'::jsonb) where p.id=old.product_id;
 end if;
 return coalesce(new,old);
end; $$;
create trigger product_variants_sync_pack_sizes after insert or update or delete on public.product_variants for each row execute procedure public.sync_product_pack_sizes();
