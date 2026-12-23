-- A reference can be a link, a file, both, or an empty draft.
alter table public.regulatory_texts
  alter column title set default 'Référence sans titre',
  alter column url set default '',
  drop constraint regulatory_texts_url_check,
  add constraint regulatory_texts_url_check check (url = '' or (
    char_length(url) <= 8000 and url !~ '[[:space:]]' and position(chr(92) in url) = 0
    and url ~ '^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?([/?#].*)?$'
  )),
  add column attachment_path text,
  add column attachment_name text,
  add constraint regulatory_attachment_pair check (
    (attachment_path is null) = (attachment_name is null)
    and (attachment_name is null or (
      char_length(attachment_name) between 1 and 255 and attachment_name = btrim(attachment_name)
      and attachment_name !~ '[[:cntrl:]/]' and position(chr(92) in attachment_name) = 0
      and attachment_name ~* '^.+[.](pdf|png|jpe?g|webp|docx?|xlsx?|pptx?|txt|csv|odt|ods)$'
    ))
  );
alter table public.regulatory_reviews
  add column attachment_path_snapshot text,
  add column attachment_name_snapshot text;

grant insert(attachment_path,attachment_name), update(attachment_path,attachment_name)
  on public.regulatory_texts to authenticated;
grant insert(attachment_path_snapshot) on public.regulatory_reviews to authenticated;

create unique index regulatory_texts_attachment_idx on public.regulatory_texts(attachment_path)
  where attachment_path is not null;
create index regulatory_reviews_attachment_idx on public.regulatory_reviews(attachment_path_snapshot)
  where attachment_path_snapshot is not null;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('regulatory-attachments', 'regulatory-attachments', false, 20971520, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/csv',
  'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/octet-stream'
]);

-- A path is single-use, even after an unreviewed file has been detached.
create table private.regulatory_attachment_bindings (
  path text primary key,
  text_id uuid not null references public.regulatory_texts(id) on delete cascade
);
create index regulatory_attachment_bindings_text_idx on private.regulatory_attachment_bindings(text_id);
alter table private.regulatory_attachment_bindings enable row level security;
revoke all on private.regulatory_attachment_bindings from public, anon, authenticated;

create function private.regulatory_attachment_upload_allowed(p_path text, p_owner text)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and p_owner = auth.uid()::text
    and p_path ~ ('^' || public.current_planning_company_id()::text ||
      '/(safety|transport)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    and public.regulatory_library_has_access(split_part(p_path, '/', 2), true)
    and not exists(select 1 from private.regulatory_attachment_bindings where path = p_path);
$$;

-- An upload can only be opened through a currently visible text or review.
-- The remove() API also needs SELECT to identify the uploader's unused object.
create function private.regulatory_attachment_read_allowed(p_path text, p_owner text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.regulatory_texts t where t.attachment_path = p_path)
    or exists(select 1 from public.regulatory_reviews r where r.attachment_path_snapshot = p_path)
    or (storage.allow_only_operation('storage.object.delete_many') and p_owner = auth.uid()::text
        and split_part(p_path, '/', 1) = public.current_planning_company_id()::text
        and public.regulatory_library_has_access(split_part(p_path, '/', 2), true));
$$;

-- Lock the same object as the binding trigger, then check all references,
-- including archived and inaccessible ones, before allowing Storage cleanup.
create function private.regulatory_attachment_delete_allowed(p_path text, p_owner text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_owner is distinct from auth.uid()::text
    or split_part(p_path, '/', 1) is distinct from public.current_planning_company_id()::text
    or public.regulatory_library_has_access(split_part(p_path, '/', 2), true) is not true then
    return false;
  end if;
  perform 1 from storage.objects where bucket_id = 'regulatory-attachments'
    and name = p_path and owner_id = auth.uid()::text for update;
  return found
    and not exists(select 1 from public.regulatory_texts where attachment_path = p_path)
    and not exists(select 1 from public.regulatory_reviews where attachment_path_snapshot = p_path);
end $$;

revoke all on function private.regulatory_attachment_upload_allowed(text,text),
  private.regulatory_attachment_read_allowed(text,text), private.regulatory_attachment_delete_allowed(text,text)
  from public, anon;
grant execute on function private.regulatory_attachment_upload_allowed(text,text),
  private.regulatory_attachment_read_allowed(text,text), private.regulatory_attachment_delete_allowed(text,text)
  to authenticated;

-- Keep other buckets' permissive policies from expanding these permissions.
create policy regulatory_attachment_access on storage.objects for all to authenticated
  using (bucket_id = 'regulatory-attachments') with check (bucket_id = 'regulatory-attachments');
create policy regulatory_attachment_anon_guard on storage.objects as restrictive for all to anon
  using (bucket_id <> 'regulatory-attachments') with check (bucket_id <> 'regulatory-attachments');
create policy regulatory_attachment_insert on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'regulatory-attachments' or private.regulatory_attachment_upload_allowed(name, owner_id));
create policy regulatory_attachment_read on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'regulatory-attachments' or private.regulatory_attachment_read_allowed(name, owner_id));
create policy regulatory_attachment_update_guard on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'regulatory-attachments') with check (bucket_id <> 'regulatory-attachments');
create policy regulatory_attachment_delete on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'regulatory-attachments' or private.regulatory_attachment_delete_allowed(name, owner_id));

create or replace function public.regulatory_text_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op='UPDATE' and row(new.id,new.company_id,new.created_at) is distinct from row(old.id,old.company_id,old.created_at) then
    raise exception 'L’identité de la référence réglementaire ne peut pas être modifiée.' using errcode='23514';
  end if;
  if tg_op='UPDATE' and new.attachment_path is not distinct from old.attachment_path
      and new.attachment_name is distinct from old.attachment_name then
    raise exception 'Remplacez la pièce jointe pour en modifier le nom.' using errcode='23514';
  end if;
  new.title := coalesce(nullif(btrim(new.title), ''), 'Référence sans titre');
  new.url := coalesce(btrim(new.url), '');
  new.updated_at := clock_timestamp();
  return new;
end $$;

-- Runs only after the normal reference RLS checks. A category change keeps
-- the original immutable object and its reviews under the new category's RLS.
create function private.bind_regulatory_attachment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  object_metadata jsonb;
begin
  if new.attachment_path is null or (tg_op='UPDATE' and new.attachment_path = old.attachment_path) then
    return new;
  end if;
  if auth.uid() is null or new.company_id is distinct from public.current_planning_company_id()
    or split_part(new.attachment_path, '/', 2) is distinct from new.category
    or private.regulatory_attachment_upload_allowed(new.attachment_path, auth.uid()::text) is not true then
    raise exception 'Pièce jointe non autorisée dans cette rubrique.' using errcode='42501';
  end if;
  select o.metadata into object_metadata from storage.objects o
    where o.bucket_id='regulatory-attachments' and o.name=new.attachment_path
      and o.owner_id=auth.uid()::text for share;
  if not found then
    raise exception 'Pièce jointe introuvable ou inaccessible.' using errcode='42501';
  end if;
  if coalesce(object_metadata->>'size','') !~ '^[0-9]{1,10}$'
    or (object_metadata->>'size')::bigint not between 1 and 20971520
    or not exists (
      select 1 from storage.buckets b where b.id='regulatory-attachments'
        and split_part(object_metadata->>'mimetype',';',1)=any(b.allowed_mime_types)
    ) then
    raise exception 'Format ou taille de la pièce jointe non autorisé.' using errcode='23514';
  end if;
  insert into private.regulatory_attachment_bindings(path,text_id) values(new.attachment_path,new.id);
  return new;
end $$;
revoke all on function private.bind_regulatory_attachment() from public, anon, authenticated;
create trigger bind_regulatory_attachment after insert or update of attachment_path on public.regulatory_texts
for each row execute function private.bind_regulatory_attachment();

-- The reviewed source must still be the URL and file displayed when the review was opened.
-- FOR SHARE keeps the source stable until this insert transaction completes.
create or replace function public.regulatory_review_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  source public.regulatory_texts;
  actor_name text;
begin
  if tg_op<>'INSERT' then
    raise exception 'Une revue enregistrée est immuable. Enregistrez une nouvelle revue.' using errcode='23514';
  end if;
  select * into source from public.regulatory_texts t where t.id=new.text_id for share;
  if source.id is null or auth.uid() is null or source.company_id<>public.current_planning_company_id()
      or not public.regulatory_library_has_access(source.category,true) then
    raise exception 'Revue non autorisée dans cette rubrique.' using errcode='42501';
  end if;
  if new.url_snapshot is distinct from source.url
      or new.attachment_path_snapshot is distinct from source.attachment_path then
    raise exception 'REGULATORY_SOURCE_CHANGED' using errcode='40001';
  end if;
  select coalesce(nullif(btrim(p.display_name),''),nullif(btrim(p.email),''),'Utilisateur')
  into actor_name from public.profiles p where p.id=auth.uid();
  if actor_name is null then raise exception 'Profil introuvable.' using errcode='42501'; end if;
  new.company_id:=source.company_id;
  new.reviewed_at:=clock_timestamp();
  new.reviewer_id:=auth.uid();
  new.reviewer_name:=left(actor_name,200);
  new.title_snapshot:=source.title;
  new.url_snapshot:=source.url;
  new.attachment_path_snapshot:=source.attachment_path;
  new.attachment_name_snapshot:=source.attachment_name;
  return new;
end $$;
revoke all on function public.regulatory_review_guard() from public,anon,authenticated;

-- Legacy calls can still delete a text without a file. They must never delete
-- a newly attached file that the administrator has not seen and confirmed.
drop function public.delete_regulatory_text(uuid, text, text, text);
drop function private.delete_regulatory_text(uuid, text, text, text);
create function private.delete_regulatory_text(p_text_id uuid, p_category text, p_title text, p_url text, p_attachment_path text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
begin
  if auth.uid() is null
    or not public.has_company_role(company, array['admin'])
    or not exists (
      select 1 from public.role_module_permissions
      where role_key = 'admin' and module_key = 'admin' and is_visible
    )
    or public.regulatory_library_has_access(p_category, true) is not true
  then
    raise exception 'Suppression de ce lien réglementaire non autorisée.' using errcode = '42501';
  end if;

  -- Compare the confirmed source in the write itself, also after any lock wait.
  update public.regulatory_texts
  set deleted_at = clock_timestamp(), deleted_by = auth.uid()
  where id = p_text_id and company_id = company and deleted_at is null
    and category = p_category and title = p_title and url = p_url
    and attachment_path is not distinct from p_attachment_path;
  return found;
end $$;

create function public.delete_regulatory_text(p_text_id uuid, p_category text, p_title text, p_url text, p_attachment_path text default null)
returns boolean language sql security invoker set search_path = '' as $$
  select private.delete_regulatory_text(p_text_id, p_category, p_title, p_url, p_attachment_path);
$$;

revoke all on function private.delete_regulatory_text(uuid, text, text, text, text),
  public.delete_regulatory_text(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function private.delete_regulatory_text(uuid, text, text, text, text),
  public.delete_regulatory_text(uuid, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
