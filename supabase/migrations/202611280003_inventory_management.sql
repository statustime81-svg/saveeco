-- Simple inventory: restock paid cancelled orders once, and release pending reservations on admin cancellation.
alter table public.orders add column if not exists inventory_restocked_at timestamptz;

create or replace function public.restore_inventory_for_cancelled_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
begin
  if new.order_status = 'cancelled' and old.order_status is distinct from 'cancelled' then
    if old.payment_status = 'pending' and new.payment_status = 'pending' then
      for item in select variant_id, quantity from public.order_items where order_id = old.id loop
        update public.product_variants
        set reserved_qty = greatest(0, reserved_qty - item.quantity)
        where id = item.variant_id;
      end loop;
      new.payment_status := 'failed';
      new.reserved_until := now();
    elsif old.payment_status in ('paid', 'refund_pending', 'refunded') and old.inventory_restocked_at is null then
      for item in select variant_id, quantity from public.order_items where order_id = old.id loop
        update public.product_variants
        set stock_qty = stock_qty + item.quantity
        where id = item.variant_id;
      end loop;
      new.inventory_restocked_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_restore_inventory_on_cancel on public.orders;
create trigger orders_restore_inventory_on_cancel
before update of order_status on public.orders
for each row execute procedure public.restore_inventory_for_cancelled_order();

revoke all on function public.restore_inventory_for_cancelled_order() from public, anon, authenticated;

-- Product pack stock changes are polled by the storefront query every 15 seconds.

-- Stop new checkouts from consuming the last five units of any pack. A checkout may leave exactly five units; the public storefront then pauses further orders.
create or replace function public.protect_low_inventory_reservation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reserved_qty > old.reserved_qty
     and new.stock_qty - new.reserved_qty < 5 then
    raise exception 'This pack is low in stock and temporarily unavailable for online purchase';
  end if;
  return new;
end;
$$;

drop trigger if exists product_variants_protect_low_inventory on public.product_variants;
create trigger product_variants_protect_low_inventory
before update of reserved_qty on public.product_variants
for each row execute procedure public.protect_low_inventory_reservation();
revoke all on function public.protect_low_inventory_reservation() from public, anon, authenticated;
