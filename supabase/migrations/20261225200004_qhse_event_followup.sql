-- A report keeps its original location, declaration and author. Only the RPC
-- below can advance its treatment state or append to the audit trail.
alter table public.qhse_events add column treatment_status text not null default 'untreated'
  check (treatment_status in ('untreated', 'ongoing', 'closed'));

create table public.qhse_event_updates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.qhse_events(id) on delete restrict,
  kind text not null check (kind in ('comment','action','media','proof','closed')),
  created_at timestamptz not null default clock_timestamp(),
  author_id uuid not null default auth.uid(),
  author_name text not null,
  body text check (char_length(body) <= 5000 and body ~ '[^[:space:]]'),
  file_name text check (char_length(btrim(file_name)) between 1 and 255),
  storage_path text unique,
  object_id uuid unique references storage.objects(id) on delete restrict,
  check ((kind in ('comment','action')) = (body is not null)),
  check ((kind in ('media','proof')) = (file_name is not null)
    and (file_name is null) = (storage_path is null) and (file_name is null) = (object_id is null))
);
create index qhse_event_updates_history on public.qhse_event_updates (event_id, created_at desc, id);
alter table public.qhse_event_updates enable row level security;
revoke all on public.qhse_event_updates from public, anon, authenticated;
grant select on public.qhse_event_updates to authenticated;
create policy qhse_event_updates_read on public.qhse_event_updates for select to authenticated
  using (exists (select 1 from public.qhse_events e where e.id = event_id));

-- No stable public URLs, no overwriting evidence. Files are staged in an
-- event-specific directory before association, which also locks deletion.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('qhse-event-files', 'qhse-event-files', false, 52428800, array[
  'image/jpeg','image/png','image/webp','image/heic','image/heif','video/mp4','video/quicktime','video/webm',
  'application/pdf','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]);
create policy qhse_event_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'qhse-event-files' and owner_id = (select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
  and exists (select 1 from public.qhse_events e
    where e.id::text = split_part(name, '/', 1) and e.treatment_status <> 'closed')
);
create policy qhse_event_files_read on storage.objects for select to authenticated using (
  bucket_id = 'qhse-event-files' and (
    exists (select 1 from public.qhse_event_updates u where u.object_id = storage.objects.id)
    or (owner_id = (select auth.uid())::text and exists (
      select 1 from public.qhse_events e where e.id::text = split_part(name, '/', 1)
    ))
  )
);
create policy qhse_event_files_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'qhse-event-files' and owner_id = (select auth.uid())::text
  and exists (select 1 from public.qhse_events e where e.id::text = split_part(name, '/', 1))
  and not exists (select 1 from public.qhse_event_updates u where u.object_id = storage.objects.id)
);

-- can_sign is the existing assignment check, including a temporary captain
-- specifically appointed for today. Reading a report never grants closure.
create function public.qhse_event_followup(p_event_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'treatment_status', e.treatment_status,
    'can_close', e.treatment_status <> 'closed' and (site.can_sign or
      public.has_company_role(e.company_id, array['admin','direction','armement'])),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'created_at', u.created_at, 'kind', u.kind,
        'author_name', u.author_name, 'body', u.body, 'file_name', u.file_name,
        'storage_path', u.storage_path) order by u.created_at desc, u.id)
      from public.qhse_event_updates u where u.event_id = e.id
    ), '[]'::jsonb)
  )
  from public.qhse_events e join private.work_permit_locations() site on site.id = e.vessel_id
  where e.id = p_event_id;
$$;

create function private.append_qhse_event_update(
  p_event_id uuid, p_kind text, p_body text, p_file_name text, p_storage_path text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  manager boolean := coalesce(public.has_company_role(company, array['admin','direction','armement']), false);
  captain boolean;
  previous text;
  author text;
  uploaded storage.objects;
begin
  select e.treatment_status, site.can_sign into previous, captain
    from public.qhse_events e join private.work_permit_locations() site on site.id = e.vessel_id
    where e.id = p_event_id and e.company_id = company for update of e;
  if not found or auth.uid() is null or (p_kind = 'closed' and not (manager or coalesce(captain, false))) then
    raise exception 'Suivi non autorisé pour cette déclaration.' using errcode = '42501';
  end if;
  if previous = 'closed' then
    raise exception 'Cette déclaration est déjà soldée.' using errcode = '55000';
  end if;

  select coalesce(nullif(btrim(concat_ws(' ', person.first_name, person.last_name)), ''),
    nullif(btrim(profile.display_name), ''), 'Compte ' || left(profile.id::text, 8))
  into author from public.profiles profile
  left join public.people person on person.user_id = profile.id and person.company_id = company and person.active
  where profile.id = auth.uid() order by person.id limit 1;

  if p_kind in ('media','proof') then
    select o.* into uploaded from storage.objects o
    join storage.buckets b on b.id = o.bucket_id
    where o.bucket_id = 'qhse-event-files' and o.name = p_storage_path and o.owner_id = auth.uid()::text
      and split_part(o.name, '/', 1) = p_event_id::text
      and o.metadata->>'mimetype' = any(b.allowed_mime_types)
      and (p_kind = 'proof' or o.metadata->>'mimetype' ~ '^(image|video)/')
      and (o.metadata->>'size')::bigint between 1 and b.file_size_limit;
    if not found or p_file_name is null or p_file_name ~ '[[:cntrl:]/\\]'
      or not (p_file_name ~* '\.(jpe?g|png|webp|heic|heif|mp4|mov|webm)$'
           or (p_kind = 'proof' and p_file_name ~* '\.(pdf|docx|xlsx|txt)$')) then
      raise exception 'Cette pièce jointe est inaccessible ou invalide.' using errcode = '22023';
    end if;
  end if;

  insert into public.qhse_event_updates(event_id,kind,author_name,body,file_name,storage_path,object_id)
    values(p_event_id, p_kind, author, btrim(p_body), btrim(p_file_name), p_storage_path, uploaded.id);
  if p_kind = 'closed' or (p_kind = 'comment' and manager and previous = 'untreated') then
    update public.qhse_events set treatment_status = case p_kind when 'closed' then 'closed' else 'ongoing' end
      where id = p_event_id;
  end if;
end;
$$;

create function public.append_qhse_event_update(
  p_event_id uuid, p_kind text, p_body text default null, p_file_name text default null, p_storage_path text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  perform private.append_qhse_event_update(p_event_id, p_kind, p_body, p_file_name, p_storage_path);
  return public.qhse_event_followup(p_event_id);
end;
$$;
revoke all on function private.append_qhse_event_update(uuid,text,text,text,text),
  public.append_qhse_event_update(uuid,text,text,text,text), public.qhse_event_followup(uuid)
  from public, anon, authenticated;
grant execute on function private.append_qhse_event_update(uuid,text,text,text,text),
  public.append_qhse_event_update(uuid,text,text,text,text), public.qhse_event_followup(uuid)
  to authenticated;
