-- A company-wide calendar annotation is independent of every person's
-- assignments, absences, balances and published roster.
create table public.planning_collective_bands (
  id bigint generated always as identity primary key,
  company_id bigint not null references public.companies(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  label text not null,
  revision integer not null default 1 check (revision > 0),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  updated_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint planning_collective_bands_label_check
    check (char_length(label) between 1 and 100 and label = btrim(label)),
  constraint planning_collective_bands_dates_check
    check (starts_on >= date '0001-01-01' and ends_on <= date '9999-12-31'
      and ends_on - starts_on between 0 and 365),
  -- btree_gist is already used by working_time_intervals. Enforce dates
  -- inclusively at index level, including across simultaneous requests.
  constraint planning_collective_bands_no_overlap exclude using gist (
    company_id with =,
    daterange(starts_on, ends_on, '[]') with &&
  )
);

create index planning_collective_bands_company_start_idx
  on public.planning_collective_bands (company_id, starts_on);
alter table public.planning_collective_bands enable row level security;
revoke all on table public.planning_collective_bands from public, anon, authenticated;
revoke all on sequence public.planning_collective_bands_id_seq from public, anon, authenticated;
grant select (id, starts_on, ends_on, label, revision) on public.planning_collective_bands to authenticated;

-- The label applies to the whole company. Unlike assignment rows it contains
-- neither vessel-specific nor employee-specific information.
create policy planning_collective_bands_read on public.planning_collective_bands
  for select to authenticated using (
    company_id = (select public.current_planning_company_id())
    and (select public.has_company_role(public.current_planning_company_id(),
      array['admin', 'direction', 'armement', 'capitaine', 'marin']))
  );

create function private.save_planning_collective_band(
  p_id bigint, p_revision integer, p_starts_on date, p_ends_on date, p_label text
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  clean_label text := regexp_replace(p_label, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  saved public.planning_collective_bands%rowtype;
begin
  if auth.uid() is null or company is null
    or not public.has_company_role(company, array['admin', 'direction', 'armement'])
    or not public.planning_user_can('edit_event', company, null, null, null) then
    raise exception using errcode = '42501', message = 'PLANNING_PERMISSION_DENIED';
  end if;
  if (p_id is null) <> (p_revision is null) or p_id < 1 or p_revision < 1
    or p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on
    or p_starts_on < date '0001-01-01' or p_ends_on > date '9999-12-31'
    or clean_label is null or char_length(clean_label) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'PLANNING_COLLECTIVE_INVALID';
  end if;
  if p_ends_on - p_starts_on >= 366 then
    raise exception using errcode = '22023', message = 'PLANNING_COLLECTIVE_INVALID';
  end if;

  if p_id is null then
    insert into public.planning_collective_bands (company_id, starts_on, ends_on, label)
      values (company, p_starts_on, p_ends_on, clean_label)
      returning * into saved;
  else
    update public.planning_collective_bands
      set starts_on = p_starts_on, ends_on = p_ends_on, label = clean_label,
          revision = revision + 1, updated_by = auth.uid(), updated_at = clock_timestamp()
      where id = p_id and company_id = company and revision = p_revision
      returning * into saved;
    if not found then
      raise exception using errcode = '55000', message = 'PLANNING_COLLECTIVE_STALE';
    end if;
  end if;

  return jsonb_build_object('id', saved.id, 'starts_on', saved.starts_on,
    'ends_on', saved.ends_on, 'label', saved.label, 'revision', saved.revision);
exception when exclusion_violation then
  raise exception using errcode = '23P01', message = 'PLANNING_COLLECTIVE_OVERLAP';
end;
$$;

create function private.delete_planning_collective_band(p_id bigint, p_revision integer)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
begin
  if auth.uid() is null or company is null
    or not public.has_company_role(company, array['admin', 'direction', 'armement'])
    or not public.planning_user_can('edit_event', company, null, null, null) then
    raise exception using errcode = '42501', message = 'PLANNING_PERMISSION_DENIED';
  end if;
  if p_id is null or p_revision is null or p_id < 1 or p_revision < 1 then
    raise exception using errcode = '22023', message = 'PLANNING_COLLECTIVE_INVALID';
  end if;
  delete from public.planning_collective_bands
    where id = p_id and company_id = company and revision = p_revision;
  if not found then
    raise exception using errcode = '55000', message = 'PLANNING_COLLECTIVE_STALE';
  end if;
  return p_id;
end;
$$;

create function public.save_planning_collective_band(
  p_id bigint, p_revision integer, p_starts_on date, p_ends_on date, p_label text
) returns jsonb language sql security invoker set search_path = ''
as $$ select private.save_planning_collective_band(p_id, p_revision, p_starts_on, p_ends_on, p_label); $$;

create function public.delete_planning_collective_band(p_id bigint, p_revision integer)
returns bigint language sql security invoker set search_path = ''
as $$ select private.delete_planning_collective_band(p_id, p_revision); $$;

revoke all on function private.save_planning_collective_band(bigint, integer, date, date, text),
  public.save_planning_collective_band(bigint, integer, date, date, text),
  private.delete_planning_collective_band(bigint, integer),
  public.delete_planning_collective_band(bigint, integer) from public, anon, authenticated;
grant execute on function private.save_planning_collective_band(bigint, integer, date, date, text),
  public.save_planning_collective_band(bigint, integer, date, date, text),
  private.delete_planning_collective_band(bigint, integer),
  public.delete_planning_collective_band(bigint, integer) to authenticated;

notify pgrst, 'reload schema';
