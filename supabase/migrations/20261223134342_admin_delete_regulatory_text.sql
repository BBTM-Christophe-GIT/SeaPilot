-- Keep the source and its immutable reviews for audit, including for primary links.
alter table public.regulatory_texts
  add column deleted_at timestamptz,
  add column deleted_by uuid,
  add constraint regulatory_texts_deletion_pair check ((deleted_at is null) = (deleted_by is null));

drop index public.regulatory_texts_primary_idx;
create unique index regulatory_texts_primary_idx on public.regulatory_texts(company_id, category)
  where is_primary and deleted_at is null;

-- Review read/insert policies and the FOR SHARE review guard already require
-- a visible source. Exclude deleted sources even for managers and stale editors.
create policy regulatory_texts_active on public.regulatory_texts
  as restrictive for all to authenticated
  using (deleted_at is null) with check (deleted_at is null);

-- Only this private operation can write the two deletion columns. Keep the
-- existing column-level grants for ordinary link edits unchanged.
create function private.delete_regulatory_text(p_text_id uuid, p_category text, p_title text, p_url text)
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
    and category = p_category and title = p_title and url = p_url;
  return found;
end $$;

create function public.delete_regulatory_text(p_text_id uuid, p_category text, p_title text, p_url text)
returns boolean language sql security invoker set search_path = '' as $$
  select private.delete_regulatory_text(p_text_id, p_category, p_title, p_url);
$$;

revoke all on function private.delete_regulatory_text(uuid, text, text, text),
  public.delete_regulatory_text(uuid, text, text, text) from public, anon, authenticated;
grant execute on function private.delete_regulatory_text(uuid, text, text, text),
  public.delete_regulatory_text(uuid, text, text, text) to authenticated;

notify pgrst, 'reload schema';
