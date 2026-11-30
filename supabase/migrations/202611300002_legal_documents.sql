-- Admin-managed documents displayed on the public /legal page.
create table if not exists public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  title_en text not null,
  description_en text,
  document_url text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_updated_at on public.legal_documents;
create trigger set_updated_at
before update on public.legal_documents
for each row execute procedure public.set_updated_at();

alter table public.legal_documents enable row level security;
grant select on public.legal_documents to anon, authenticated;
grant insert, update, delete on public.legal_documents to authenticated;

drop policy if exists "Public can view active legal documents" on public.legal_documents;
create policy "Public can view active legal documents"
on public.legal_documents for select to anon, authenticated
using (is_active or public.is_admin());

drop policy if exists "Admins manage legal documents" on public.legal_documents;
create policy "Admins manage legal documents"
on public.legal_documents for all to authenticated
using (public.is_admin())
with check (public.is_admin());

-- Allow PDF and Microsoft Word policy/document uploads in the existing public documents bucket.
update storage.buckets
set file_size_limit = 26214400,
    allowed_mime_types = array[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/webp'
    ]
where id = 'documents';

-- Make the newly-created table visible to Supabase REST/PostgREST immediately.
notify pgrst, 'reload schema';
