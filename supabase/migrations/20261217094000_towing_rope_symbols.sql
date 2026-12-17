-- Keep saved choices and allow an eye splice as a distinct Dyneema symbol.
alter table public.towing_category_symbols
  drop constraint towing_category_symbols_symbol_check,
  add constraint towing_category_symbols_symbol_check check (
    symbol in ('default','bridle','shackle','wire','line','dyneema','dyneema_eye','chain','hook','plate')
  );

-- A revision stores only overrides. An empty object restores the built-in drawings.
create function private.valid_towing_symbol_catalog(p_designs jsonb)
returns boolean language plpgsql immutable strict set search_path = ''
as $$
declare
  symbol_key text;
  design jsonb;
  uri text;
  content bytea;
begin
  if jsonb_typeof(p_designs) <> 'object' then return false; end if;
  for symbol_key, design in select key, value from jsonb_each(p_designs) loop
    if symbol_key not in ('bridle','shackle','wire','line','dyneema','dyneema_eye','chain','hook','plate')
      or jsonb_typeof(design) <> 'object' then
      return false;
    end if;
    if design - array['label','image'] <> '{}'::jsonb then return false; end if;
    if design ? 'label' and (
      jsonb_typeof(design->'label') <> 'string'
      or length(design->>'label') not between 1 and 40
      or design->>'label' !~ '[^[:space:]]'
    ) then return false; end if;
    if design ? 'image' then
      uri := design->>'image';
      if jsonb_typeof(design->'image') <> 'string' or octet_length(uri) > 700000
        or uri !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$' then
        return false;
      end if;
      content := decode(split_part(uri, ',', 2), 'base64');
      if uri like 'data:image/png;%' then
        if substr(content, 1, 8) <> decode('89504e470d0a1a0a', 'hex') then return false; end if;
      elsif substr(content, 1, 3) <> decode('ffd8ff', 'hex') then
        return false;
      end if;
    end if;
  end loop;
  return true;
exception when invalid_parameter_value then
  return false; -- Invalid base64 padding.
end;
$$;
revoke all on function private.valid_towing_symbol_catalog(jsonb) from public, anon, authenticated, service_role;
grant execute on function private.valid_towing_symbol_catalog(jsonb) to authenticated;

-- Plans can reopen any previous revision. Concurrent saves of the same
-- revision conflict on the primary key rather than overwriting a drawing.
create table public.towing_symbol_catalogs (
  company_id bigint not null references public.companies(id) on delete cascade,
  revision integer not null check (revision >= 1),
  designs jsonb not null check (private.valid_towing_symbol_catalog(designs)),
  created_at timestamptz not null default now(),
  primary key (company_id, revision)
);

alter table public.towing_symbol_catalogs enable row level security;
revoke all on public.towing_symbol_catalogs from public, anon, authenticated, service_role;
grant select, insert on public.towing_symbol_catalogs to authenticated;
create policy towing_symbol_catalogs_read on public.towing_symbol_catalogs
  for select to authenticated
  using (company_id = (select public.current_planning_company_id()) and (select public.has_role('admin')));
create policy towing_symbol_catalogs_insert on public.towing_symbol_catalogs
  for insert to authenticated
  with check (company_id = (select public.current_planning_company_id()) and (select public.has_role('admin')));

notify pgrst, 'reload schema';
