-- One catalogue per company, including categories not yet assigned to a plan.
create table public.fleet_plan_categories (
  company_id bigint not null references public.companies(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80 and name !~ '^\s|\s$|[[:cntrl:]]'),
  primary key (company_id, id)
);
create unique index fleet_plan_categories_name_idx
  on public.fleet_plan_categories (company_id, lower(regexp_replace(name, '\s+', ' ', 'g')));

-- Existing files need no backfill. The original filename stays encoded in file_key.
-- Deleting a Storage object removes only its own labels, never its category.
create table public.fleet_plan_metadata (
  company_id bigint not null,
  vessel_id bigint not null,
  file_key text not null check (file_key ~ '^[0-9a-f-]{36}[.][A-Za-z0-9_-]+$'),
  display_name text check (char_length(display_name) between 1 and 255 and display_name !~ '^\s|\s$|[[:cntrl:]]'),
  category_id uuid,
  object_id uuid not null unique references storage.objects(id) on delete cascade,
  storage_path text generated always as (company_id::text || '/' || vessel_id::text || '/' || file_key) stored,
  primary key (company_id, vessel_id, file_key),
  foreign key (vessel_id, company_id) references public.vessels(id, company_id) on delete cascade,
  foreign key (company_id, category_id) references public.fleet_plan_categories(company_id, id)
);
create index fleet_plan_metadata_category_idx on public.fleet_plan_metadata (company_id, category_id);

-- Storage can keep multiple versions of a path. Reference its stable primary
-- key and resolve it under the caller's Storage policies, never from user input.
create function private.link_fleet_plan_object() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  select o.id into new.object_id
    from storage.objects o
    where o.bucket_id = 'fleet-capacity-plans'
      and o.name = new.company_id::text || '/' || new.vessel_id::text || '/' || new.file_key
      and (to_jsonb(o)->>'archived_at') is null;
  if new.object_id is null then
    raise foreign_key_violation using message = 'Plan introuvable pour ce navire.';
  end if;
  return new;
end;
$$;
revoke all on function private.link_fleet_plan_object() from public, anon, authenticated;
create trigger link_fleet_plan_object before insert or update on public.fleet_plan_metadata
  for each row execute function private.link_fleet_plan_object();

alter table public.fleet_plan_categories enable row level security;
alter table public.fleet_plan_metadata enable row level security;
revoke all on public.fleet_plan_categories, public.fleet_plan_metadata from public, anon, authenticated;
grant select, insert(company_id, name) on public.fleet_plan_categories to authenticated;
grant select, insert, update on public.fleet_plan_metadata to authenticated;

-- Apply the same vessel visibility and management rules as the private bucket.
create policy fleet_plan_categories_read on public.fleet_plan_categories for select to authenticated
  using (exists (
    select 1 from public.vessels v
    where v.company_id = fleet_plan_categories.company_id and v.asset_kind = 'vessel'
  ));
create policy fleet_plan_categories_insert on public.fleet_plan_categories for insert to authenticated
  with check (public.has_company_role(company_id, array['admin']) and exists (
    select 1 from public.vessels v
    where v.company_id = fleet_plan_categories.company_id and v.asset_kind = 'vessel'
      and public.planning_user_can('manage_vessels', v.company_id, v.id)
  ));

create policy fleet_plan_metadata_read on public.fleet_plan_metadata for select to authenticated
  using (private.fleet_capacity_plan_allowed(storage_path, false));
create policy fleet_plan_metadata_insert on public.fleet_plan_metadata for insert to authenticated
  with check (private.fleet_capacity_plan_allowed(storage_path, true));
create policy fleet_plan_metadata_update on public.fleet_plan_metadata for update to authenticated
  using (private.fleet_capacity_plan_allowed(storage_path, true))
  with check (private.fleet_capacity_plan_allowed(storage_path, true));
