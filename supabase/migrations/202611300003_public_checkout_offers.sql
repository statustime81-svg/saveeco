-- Let the storefront read active promotion rules so checkout can show a live estimate.
-- Order creation still recalculates every discount and tax on the server.
drop policy if exists "Public can view active promotions" on public.promotions;
create policy "Public can view active promotions"
on public.promotions for select to anon, authenticated
using (
  is_active
  and (starts_at is null or starts_at <= now())
  and (ends_at is null or ends_at >= now())
);

notify pgrst, 'reload schema';
