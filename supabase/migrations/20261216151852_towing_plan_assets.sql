-- Four deployment-managed sources per company. The browser has no direct
-- access to this table, and cannot choose an asset key or a company.
create table private.towing_plan_assets (
  company_id bigint not null references public.companies(id),
  asset_key text not null check (asset_key in ('landemer', 'suroit', 'le rozel', 'apave')),
  content bytea not null check (octet_length(content) between 9 and 2097152),
  primary key (company_id, asset_key),
  constraint towing_plan_assets_signature_check check (
    case when asset_key = 'apave'
      then substr(content, 1, 5) = decode('255044462d', 'hex') -- %PDF-
      else substr(content, 1, 8) = decode('89504e470d0a1a0a', 'hex') -- PNG
    end
  )
);
alter table private.towing_plan_assets enable row level security;
revoke all on private.towing_plan_assets from public, anon, authenticated, service_role;

create function private.get_towing_plan_assets(p_vessel_id bigint)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  company bigint := public.current_planning_company_id();
  drawing_key text;
begin
  if auth.uid() is null or company is null or private.can_access_towing_plan(company, p_vessel_id) is not true then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;

  select translate(public.normalize_import_label(v.name), 'îï', 'ii') into drawing_key
  from public.vessels v where v.id = p_vessel_id and v.company_id = company;
  if drawing_key is null or drawing_key not in ('landemer', 'suroit', 'le rozel') then
    raise exception using errcode = '42501', message = 'TOWING_PLAN_PERMISSION_DENIED';
  end if;

  -- encode() wraps base64 at 76 characters. Remove its line breaks and keep
  -- each missing source as JSON null, independently of the other source.
  return jsonb_build_object(
    'drawing_base64', (
      select translate(encode(content, 'base64'), E'\r\n', '')
      from private.towing_plan_assets where company_id = company and asset_key = drawing_key
    ),
    'apave_base64', (
      select translate(encode(content, 'base64'), E'\r\n', '')
      from private.towing_plan_assets where company_id = company and asset_key = 'apave'
    )
  );
end;
$$;
revoke all on function private.get_towing_plan_assets(bigint) from public, anon, service_role;
grant execute on function private.get_towing_plan_assets(bigint) to authenticated;

create function public.get_towing_plan_assets(p_vessel_id bigint)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select private.get_towing_plan_assets(p_vessel_id);
$$;
revoke all on function public.get_towing_plan_assets(bigint) from public, anon, service_role;
grant execute on function public.get_towing_plan_assets(bigint) to authenticated;

notify pgrst, 'reload schema';
