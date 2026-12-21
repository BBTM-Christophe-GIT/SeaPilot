-- 30 MiB per synchronized procedure source and its published PDF. Linked
-- historical Drive documents and native Storage backups keep their own rules.
alter table public.procedures
  add constraint procedures_drive_source_size_check check (
    source_google_drive_path is null or source_google_drive_file_id is not null
    or source_storage_path is not null or source_size_bytes is null
    or source_size_bytes between 1 and 31457280
  );

alter table public.published_procedures
  drop constraint published_procedures_drive_check,
  add constraint published_procedures_drive_check check (
    (google_drive_path is null and drive_sha256 is null)
    or (public.procedure_drive_path_valid(google_drive_path, true)
      and google_drive_path not like '%/%'
      and drive_sha256 is not null and drive_sha256 ~ '^[a-f0-9]{64}$'
      and size_bytes is not null and size_bytes between 1 and 31457280
      and mime_type = 'application/pdf' and file_name = google_drive_path
      and storage_bucket is null and storage_path is null)
  );

-- Retain the existing role checks, grants and publication workflow. In the
-- shared Blob validator, change only the procedure-publications-drive branch.
do $migration$
declare
  target regprocedure;
  definition text;
  needle text;
begin
  for target, needle in values
    ('public.publish_procedure_drive(bigint,text,bigint,text)'::regprocedure,
      'pdf_bytes not between 1 and 26214400'),
    ('public.prepare_procedure_blob_publication(bigint,text,bigint,text)'::regprocedure,
      'pdf_bytes not between 1 and 26214400'),
    ('public.document_blob_can_upload(text,text,text,bigint,jsonb)'::regprocedure,
      E'target_bytes=publication.size_bytes\n        and target_bytes<=26214400')
  loop
    definition := replace(pg_get_functiondef(target), chr(13), '');
    if length(definition) - length(replace(definition, needle, '')) <> length(needle) then
      raise exception 'Unexpected procedure size check in %', target;
    end if;
    execute replace(definition, needle, replace(needle, '26214400', '31457280'));
  end loop;
end;
$migration$;
