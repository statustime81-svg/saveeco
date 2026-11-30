-- Add delivery contact details and require phone verification for customer tracking.
alter table public.orders add column if not exists courier_phone text;

create or replace function public.track_commerce_order(_order_number text, _phone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; items jsonb; normalized_phone text;
begin
 normalized_phone:=regexp_replace(coalesce(_phone,''),'[^0-9]','','g');
 if length(normalized_phone) not between 10 and 15 then return null; end if;
 select * into o from public.orders where order_number=upper(trim(_order_number))
   and customer_phone=normalized_phone;
 if not found then return null; end if;
 select coalesce(jsonb_agg(jsonb_build_object('product_name',product_name,'pack_size',pack_size,'quantity',quantity,'image_url',image_url) order by created_at),'[]'::jsonb)
 into items from public.order_items where order_id=o.id;
 return jsonb_build_object(
  'order_number',o.order_number,'order_status',o.order_status,'payment_status',o.payment_status,
  'total',o.total,'currency',o.currency,'created_at',o.created_at,'updated_at',o.updated_at,
  'customer_name',o.customer_name,'customer_phone',o.customer_phone,'customer_email',o.customer_email,
  'address_line',o.address_line,'landmark',o.landmark,'city',o.city,'state',o.state,'pincode',o.pincode,
  'courier_name',o.courier_name,'courier_phone',o.courier_phone,'tracking_number',o.tracking_number,
  'tracking_url',o.tracking_url,'items',items);
end; $$;
revoke all on function public.track_commerce_order(text,text) from public,anon,authenticated;
grant execute on function public.track_commerce_order(text,text) to service_role;
