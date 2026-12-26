-- The document gateway evaluates all read policies against a virtual row
-- containing only bucket_id, name and owner_id. A linked file has a unique
-- immutable path in this bucket and a restrictive FK on the actual object.
alter policy qhse_event_files_read on storage.objects using (
  bucket_id = 'qhse-event-files' and (
    exists (select 1 from public.qhse_event_updates u where u.storage_path = storage.objects.name)
    or (owner_id = (select auth.uid())::text and exists (
      select 1 from public.qhse_events e where e.id::text = split_part(name, '/', 1)
    ))
  )
);
