-- Company prices in euro cents. No row means the original plan defaults apply.
create table public.hr_training_costs (
  company_id bigint primary key references public.companies(id) on delete cascade,
  costs jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
create index hr_training_costs_actor_idx on public.hr_training_costs(updated_by);

alter table public.hr_training_costs enable row level security;
revoke all on public.hr_training_costs from public, anon, authenticated;
grant select, insert(company_id, costs), update(costs, revision) on public.hr_training_costs to authenticated;
create policy hr_training_costs_managers on public.hr_training_costs for all to authenticated
  using (public.has_company_role(company_id, array['admin','direction','armement']))
  with check (public.has_company_role(company_id, array['admin','direction','armement']));

-- Enforce the same price and revision rules for RPCs and direct table writes.
create function public.hr_training_costs_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  codes constant text[] := array['cfbs','cgo','cro','em1','em2','em3'];
  code text;
  amount numeric;
begin
  if jsonb_typeof(new.costs) is distinct from 'object' then
    raise exception 'Tarifs de formation invalides.' using errcode = '22023';
  end if;
  if not (new.costs ?& codes) or new.costs - codes <> '{}'::jsonb then
    raise exception 'Les six tarifs de formation sont attendus.' using errcode = '22023';
  end if;
  foreach code in array codes loop
    if code = 'em2' and new.costs -> code = 'null'::jsonb then continue; end if;
    if jsonb_typeof(new.costs -> code) <> 'number' then
      raise exception 'Le tarif % doit être numérique.', code using errcode = '22023';
    end if;
    amount := (new.costs ->> code)::numeric;
    if amount not between 0 and 99999999 or trunc(amount) <> amount then
      raise exception 'Tarif % invalide. Saisissez un montant en centimes entiers entre 0 et 99 999 999.', code using errcode = '22023';
    end if;
  end loop;
  if tg_op = 'UPDATE' then
    if new.revision is distinct from old.revision + 1 then
      raise exception 'Les tarifs ont changé. Rechargez-les avant de les enregistrer.' using errcode = '40001';
    end if;
  elsif new.revision is distinct from 1 then
    raise exception 'Révision initiale invalide.' using errcode = '22023';
  end if;
  new.updated_by := auth.uid();
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.hr_training_costs_guard() from public, anon, authenticated;
create trigger hr_training_costs_guard before insert or update of costs, revision on public.hr_training_costs
for each row execute function public.hr_training_costs_guard();

create function public.get_hr_training_costs()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  result jsonb;
begin
  if auth.uid() is null or not public.has_company_role(company, array['admin','direction','armement']) then
    raise exception 'Accès aux tarifs de formation refusé.' using errcode = '42501';
  end if;
  select jsonb_build_object('costs', costs, 'revision', revision) into result
  from public.hr_training_costs where company_id = company;
  return coalesce(result, jsonb_build_object('costs', null, 'revision', 0));
end $$;

create function public.save_hr_training_costs(p_costs jsonb, p_expected_revision bigint)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  result jsonb;
begin
  if auth.uid() is null or not public.has_company_role(company, array['admin','direction','armement']) then
    raise exception 'Modification des tarifs de formation refusée.' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Révision invalide.' using errcode = '22023';
  end if;
  if p_expected_revision = 0 then
    insert into public.hr_training_costs(company_id, costs) values(company, p_costs)
    on conflict (company_id) do nothing
    returning jsonb_build_object('costs', costs, 'revision', revision) into result;
  else
    update public.hr_training_costs set costs = p_costs, revision = revision + 1
    where company_id = company and revision = p_expected_revision
    returning jsonb_build_object('costs', costs, 'revision', revision) into result;
  end if;
  if result is null then
    raise exception 'Les tarifs ont changé. Rechargez-les avant de les enregistrer.' using errcode = '40001';
  end if;
  return result;
end $$;

revoke all on function public.get_hr_training_costs(), public.save_hr_training_costs(jsonb,bigint) from public, anon;
grant execute on function public.get_hr_training_costs(), public.save_hr_training_costs(jsonb,bigint) to authenticated;
notify pgrst, 'reload schema';
