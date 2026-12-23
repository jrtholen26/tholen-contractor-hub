-- Job Costs phase 2: receipts are stored only by the app's server, after it has inspected and
-- re-encoded the photo. Nobody can upload to the receipts bucket directly any more.

drop policy "Receipts: managers and assigned employees upload" on storage.objects;

-- The server records who the photo came from on the stored file; that replaces the storage
-- "owner", which is empty for files the server stores.
alter policy "Receipts: managers view all, uploaders view own" on storage.objects
  using (bucket_id = 'receipts' and private.can_read_receipt(name, user_metadata ->> 'uploaded_by'));

create or replace function private.receipt_exists(_path text, _owner uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _path is not null and exists (
    select 1 from storage.objects o
    where o.bucket_id = 'receipts'
      and o.name = _path
      -- Only files that came through the server's check carry this mark.
      and o.user_metadata ->> 'uploaded_by' is not null
      and (_owner is null or o.user_metadata ->> 'uploaded_by' = _owner::text)
  )
$$;

-- Lets the server ask, as the signed-in person, whether they may attach a receipt to this
-- expense on this job, before it stores anything. Answers for the caller only.
create function public.can_upload_receipt(_business_id uuid, _job_id uuid, _expense_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.can_upload_receipt(
    _business_id::text || '/' || _job_id::text || '/' || _expense_id::text
    || '/00000000-0000-0000-0000-000000000000.jpg'
  )
$$;

revoke all on function public.can_upload_receipt(uuid, uuid, uuid) from public, anon;
grant execute on function public.can_upload_receipt(uuid, uuid, uuid) to authenticated, service_role;