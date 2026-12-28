-- Keep manual links separate from the source inventory. Every change, including
-- returning to automatic matching, appends an event and preserves earlier choices.
set local lock_timeout = '5s';

create table pharmacy_private.stock_assignment_history (
  company_id bigint not null references public.companies(id),
  vessel_id bigint not null references public.vessels(id),
  item_id bigint not null references public.pharmacy_inventory(id),
  revision integer not null check (revision > 0),
  dotation_key text not null,
  medical_section text not null,
  designation text not null,
  action text not null check (action in ('reference', 'internal', 'automatic')),
  catalog_code text,
  changed_by uuid not null,
  changed_at timestamptz not null default clock_timestamp(),
  primary key (company_id, vessel_id, item_id, revision),
  foreign key (dotation_key, catalog_code) references pharmacy_private.d217_catalog(dotation_key, catalog_code),
  check ((action = 'reference') = (catalog_code is not null))
);
alter table pharmacy_private.stock_assignment_history enable row level security;
revoke all on pharmacy_private.stock_assignment_history from public, anon, authenticated, service_role;
create index pharmacy_assignment_history_item_idx on pharmacy_private.stock_assignment_history(item_id, revision desc);

-- A renamed lot keeps its explicit match. Archiving, changing branch or placing
-- the lot outside the dotation must not make an older decision resurface.
create view pharmacy_private.stock_assignments with (security_invoker = true) as
  select h.company_id, h.vessel_id, h.item_id, h.dotation_key, h.medical_section, h.catalog_code, h.revision
  from (
    select distinct on (company_id, vessel_id, item_id) *
    from pharmacy_private.stock_assignment_history
    order by company_id, vessel_id, item_id, revision desc
  ) h
  join public.pharmacy_inventory i on i.id = h.item_id and i.company_id = h.company_id and i.vessel_id = h.vessel_id
  where h.action <> 'automatic' and i.active and not i.outside_dotation
    and h.dotation_key = pharmacy_private.dotation_key(i.medical_dotation) and h.medical_section = i.medical_section;
revoke all on pharmacy_private.stock_assignments from public, anon, authenticated, service_role;

create function pharmacy_private.set_assignment(
  p_vessel_id bigint, p_item_id bigint, p_catalog_code text, p_internal boolean, p_revision integer
) returns void language plpgsql security definer set search_path = '' as $$
declare
  c bigint := public.current_planning_company_id();
  lot public.pharmacy_inventory%rowtype;
  dotation text;
  previous_revision integer;
  next_revision integer;
  decision text := case when p_internal then 'internal' when p_catalog_code is null then 'automatic' else 'reference' end;
begin
  if not coalesce(pharmacy_private.can_manage(c, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Accès refusé à la modification de cet inventaire.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pharmacy-catalog:' || c::text, 0));
  select i.* into lot from public.pharmacy_inventory i
  join public.vessels v on v.id = i.vessel_id and v.company_id = i.company_id
  where i.id = p_item_id and i.company_id = c and i.vessel_id = p_vessel_id and i.active and not i.outside_dotation
    and (pharmacy_private.dotation_key(i.medical_dotation) = pharmacy_private.dotation_key(v.medical_dotation)
      or (v.medical_emergency_bag and pharmacy_private.dotation_key(i.medical_dotation) = 'sac medical d''urgence'))
  for share of v, i;
  if not found or not coalesce(pharmacy_private.can_manage(c, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Article indisponible dans la dotation de ce navire.';
  end if;
  dotation := pharmacy_private.dotation_key(lot.medical_dotation);
  if p_internal is null or (p_catalog_code is not null and (p_internal or not exists (
    select 1 from pharmacy_private.d217_catalog d where d.dotation_key = dotation
      and d.medical_section = lot.medical_section and d.catalog_code = p_catalog_code
  ))) then
    raise exception using errcode = '22023', message = 'Référence incompatible avec cette dotation ou cette branche.';
  end if;

  select a.revision into previous_revision from pharmacy_private.stock_assignments a
    where a.company_id = c and a.vessel_id = p_vessel_id and a.item_id = p_item_id;
  if p_revision is distinct from coalesce(previous_revision, 0) then
    raise exception using errcode = '40001', message = 'Le rapprochement a changé. Actualisez l’inventaire.';
  end if;
  if previous_revision is null and decision = 'automatic' then return; end if;
  select coalesce(max(h.revision), 0) + 1 into next_revision from pharmacy_private.stock_assignment_history h
    where h.item_id = p_item_id;
  insert into pharmacy_private.stock_assignment_history
    (company_id, vessel_id, item_id, revision, dotation_key, medical_section, designation, action, catalog_code, changed_by)
    values (c, p_vessel_id, p_item_id, next_revision, dotation, lot.medical_section, lot.designation, decision, p_catalog_code, auth.uid());
end;
$$;

create function public.set_pharmacy_assignment(
  p_vessel_id bigint, p_item_id bigint, p_catalog_code text, p_internal boolean, p_revision integer
) returns void language sql security invoker set search_path = '' as $$
  select pharmacy_private.set_assignment(p_vessel_id, p_item_id, p_catalog_code, p_internal, p_revision);
$$;
revoke all on function pharmacy_private.set_assignment(bigint,bigint,text,boolean,integer),
  public.set_pharmacy_assignment(bigint,bigint,text,boolean,integer) from public, anon, authenticated, service_role;
grant execute on function pharmacy_private.set_assignment(bigint,bigint,text,boolean,integer),
  public.set_pharmacy_assignment(bigint,bigint,text,boolean,integer) to authenticated;

-- Resolve the effective name without replacing the name, strength, unit or
-- quantity recorded on the original lot. Multiple lots can share a reference.
create view pharmacy_private.orderable_stock with (security_invoker = true) as
  select i.company_id, i.vessel_id, i.id as item_id, i.medical_section,
    pharmacy_private.dotation_key(i.medical_dotation) as dotation_key,
    i.designation, d.catalog_code, coalesce(d.designation, i.designation) as effective_designation,
    i.outside_dotation or (a.item_id is not null and a.catalog_code is null) as internal
  from public.pharmacy_inventory i
  left join pharmacy_private.stock_assignments a on a.item_id = i.id and a.company_id = i.company_id and a.vessel_id = i.vessel_id
  left join pharmacy_private.d217_catalog d on not i.outside_dotation
    and d.dotation_key = pharmacy_private.dotation_key(i.medical_dotation) and d.medical_section = i.medical_section
    and case when a.item_id is not null then a.catalog_code = d.catalog_code
      else pharmacy_private.designation_key(d.designation) = pharmacy_private.designation_key(i.designation) end
  where i.active;
revoke all on pharmacy_private.orderable_stock from public, anon, authenticated, service_role;

-- Preserve the first-count lock and permission checks, using the effective
-- reference for the duplicate check instead of the original free-text label.
create or replace function pharmacy_private.initialize_stock_quantity(p_vessel_id bigint, p_item jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  company bigint := public.current_planning_company_id();
  dotation text;
  branch text;
  article text;
begin
  if not coalesce(pharmacy_private.can_manage(company, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Accès refusé à la modification de cet inventaire.';
  end if;
  if p_item is null or jsonb_typeof(p_item) <> 'object' or octet_length(p_item::text) > 20000 then
    raise exception using errcode = '22023', message = 'Contenu de l’article invalide.';
  end if;

  dotation := pharmacy_private.dotation_key(p_item->>'medical_dotation');
  branch := p_item->>'medical_section';
  article := pharmacy_private.designation_key(p_item->>'designation');
  if dotation = '' or nullif(article, '') is null or branch is null or branch not in ('medicines', 'equipment')
      or jsonb_typeof(p_item->'stock_quantity') is distinct from 'number'
      or not coalesce((p_item->>'active')::boolean, true)
      or coalesce((p_item->>'outside_dotation')::boolean, false) then
    raise exception using errcode = '22023', message = 'Renseignez une quantité pour un article actif de la dotation.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pharmacy-catalog:' || company::text, 0));
  if not coalesce(pharmacy_private.can_manage(company, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Navire inaccessible.';
  end if;
  if exists (
    select 1 from pharmacy_private.orderable_stock i
    where i.company_id = company and i.vessel_id = p_vessel_id and not i.internal
      and i.medical_section = branch and i.dotation_key = dotation
      and pharmacy_private.designation_key(i.effective_designation) = article
  ) then
    raise exception using errcode = '40001', message = 'Le stock de cet article est déjà renseigné. Actualisez l’inventaire.';
  end if;
  return pharmacy_private.save_item(p_vessel_id, p_item, null, null);
end;
$$;

-- An issue is immutable, including its signer. Each line is a separate receipt,
-- even when two presentations share a designation. No signature file or path
-- is copied into these tables.
create table pharmacy_private.order_batches (
  id bigint generated always as identity primary key,
  company_id bigint not null references public.companies(id),
  vessel_id bigint not null references public.vessels(id),
  batch_id uuid not null,
  issued_on date not null,
  issued_at timestamptz not null default current_timestamp,
  issued_by uuid not null,
  signer_name text not null,
  signer_function text,
  unique (company_id, vessel_id, batch_id)
);
create table pharmacy_private.order_lines (
  id bigint generated always as identity primary key,
  batch bigint not null references pharmacy_private.order_batches(id),
  position integer not null check (position > 0),
  line jsonb not null check (jsonb_typeof(line) = 'object'),
  received_at timestamptz,
  received_by uuid,
  unique (batch, position),
  check ((received_at is null) = (received_by is null))
);
alter table pharmacy_private.order_batches enable row level security;
alter table pharmacy_private.order_lines enable row level security;
revoke all on pharmacy_private.order_batches, pharmacy_private.order_lines from public, anon, authenticated, service_role;
revoke all on sequence pharmacy_private.order_batches_id_seq, pharmacy_private.order_lines_id_seq from public, anon, authenticated, service_role;

create function pharmacy_private.tracking(p_vessel_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c bigint := public.current_planning_company_id();
begin
  if not coalesce(pharmacy_private.can_access(c, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Navire inaccessible.';
  end if;
  return jsonb_build_object(
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object('item_id', a.item_id, 'dotation_key', a.dotation_key,
        'medical_section', a.medical_section, 'catalog_code', a.catalog_code, 'revision', a.revision) order by a.item_id)
      from pharmacy_private.stock_assignments a
      where a.company_id = c and a.vessel_id = p_vessel_id
    ), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(l.line || jsonb_build_object(
        'id', l.id, 'batch_id', b.batch_id, 'issued_on', b.issued_on, 'issued_at', b.issued_at,
        'signer_name', b.signer_name, 'signer_function', b.signer_function,
        'catalog_code', l.line->'catalog_code', 'item_id', l.line->'item_id'
      ) order by b.issued_at desc, b.id desc, l.position)
      from pharmacy_private.order_batches b join pharmacy_private.order_lines l on l.batch = b.id
      where b.company_id = c and b.vessel_id = p_vessel_id and l.received_at is null
    ), '[]'::jsonb)
  );
end;
$$;

create function public.pharmacy_tracking(p_vessel_id bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select pharmacy_private.tracking(p_vessel_id);
$$;
revoke all on function pharmacy_private.tracking(bigint), public.pharmacy_tracking(bigint) from public, anon, authenticated, service_role;
grant execute on function pharmacy_private.tracking(bigint), public.pharmacy_tracking(bigint) to authenticated;

create function pharmacy_private.record_order(
  p_vessel_id bigint, p_batch_id uuid, p_issued_on date, p_lines jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  c bigint := public.current_planning_company_id();
  actor uuid := auth.uid();
  batch pharmacy_private.order_batches%rowtype;
  ctx jsonb;
  entry jsonb;
  input record;
  name_key text;
  position integer := 0;
begin
  if actor is null or not coalesce(pharmacy_private.can_manage(c, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Émission non autorisée pour ce navire.';
  end if;
  if p_batch_id is null or jsonb_typeof(p_lines) is distinct from 'array' or octet_length(p_lines::text) > 4000000 then
    raise exception using errcode = '22023', message = 'Bon de commande invalide.';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 2000 then
    raise exception using errcode = '22023', message = 'Le bon doit contenir entre 1 et 2 000 lignes.';
  end if;

  -- Serialize retries with one another and with manual assignment changes.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pharmacy-catalog:' || c::text, 0));
  perform 1 from public.vessels where company_id = c and id = p_vessel_id for share;
  if not found or not coalesce(pharmacy_private.can_manage(c, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Navire inaccessible.';
  end if;
  select * into batch from pharmacy_private.order_batches b
    where b.company_id = c and b.vessel_id = p_vessel_id and b.batch_id = p_batch_id;
  if found then
    if batch.issued_by is distinct from actor or batch.issued_on is distinct from p_issued_on or p_lines is distinct from (
      select jsonb_agg(l.line order by l.position) from pharmacy_private.order_lines l where l.batch = batch.id
    ) then
      raise exception using errcode = '40001', message = 'Cet identifiant correspond déjà à un autre bon de commande.';
    end if;
    return;
  end if;

  -- Obtain date, identity and signature eligibility from the same authorized
  -- snapshot as the signed PDF. Never trust a client-supplied signer.
  ctx := pharmacy_private.purchase_order_context(p_vessel_id);
  if p_issued_on is distinct from (ctx->>'issued_on')::date then
    raise exception using errcode = '40001', message = 'La date a changé. Rouvrez le bon de commande.';
  end if;
  insert into pharmacy_private.order_batches(company_id, vessel_id, batch_id, issued_on, issued_by, signer_name, signer_function)
    values (c, p_vessel_id, p_batch_id, p_issued_on, actor, ctx->>'signer_name', ctx->>'signer_function')
    returning * into batch;

  for entry in select value from jsonb_array_elements(p_lines) loop
    position := position + 1;
    if jsonb_typeof(entry) <> 'object'
      or entry - array['dotation_key','medical_section','designation','catalog_code','item_id','quantity','unit','brand','strength'] <> '{}'::jsonb
      or jsonb_typeof(entry->'dotation_key') is distinct from 'string'
      or jsonb_typeof(entry->'designation') is distinct from 'string'
      or jsonb_typeof(entry->'unit') is distinct from 'string'
      or jsonb_typeof(entry->'quantity') is distinct from 'number'
      or jsonb_typeof(entry->'item_id') not in ('number', 'null')
      or jsonb_typeof(entry->'catalog_code') not in ('string', 'null')
      or jsonb_typeof(entry->'brand') not in ('string', 'null')
      or jsonb_typeof(entry->'strength') not in ('string', 'null') then
      raise exception using errcode = '22023', message = 'Données invalides dans une ligne de commande.';
    end if;
    select * into input from jsonb_to_record(entry) as t(
      dotation_key text, medical_section text, designation text, catalog_code text,
      item_id bigint, quantity numeric, unit text, brand text, strength text
    );
    name_key := pharmacy_private.designation_key(input.designation);
    if input.medical_section is null or input.medical_section not in ('medicines', 'equipment', 'unclassified')
      or name_key = '' or length(input.designation) > 2000 or btrim(input.unit) = '' or length(input.unit) > 100
      or length(input.brand) > 500 or length(input.strength) > 500
      or input.quantity <= 0 or input.quantity > 1000000000000 or scale(trim_scale(input.quantity)) > 3
      or (pharmacy_private.designation_key(input.unit) = 'boite' and trunc(input.quantity) <> input.quantity) then
      raise exception using errcode = '22023', message = 'Vérifiez la désignation, la quantité et l’unité de chaque article.';
    end if;
    if input.dotation_key <> pharmacy_private.dotation_key(ctx->>'medical_dotation')
      and not (input.dotation_key = 'sac medical d''urgence' and (ctx->>'medical_emergency_bag')::boolean) then
      raise exception using errcode = '40001', message = 'La dotation du navire a changé. Rouvrez le bon de commande.';
    end if;
    if input.catalog_code is not null and not exists (
      select 1 from jsonb_array_elements(ctx->'requirements') r
      where r->>'dotation_key' = input.dotation_key and r->>'medical_section' = input.medical_section
        and r->>'catalog_code' = input.catalog_code and r->>'applicability' <> 'not_applicable'
        and (input.item_id is not null or r->>'designation_key' = name_key)
    ) then
      raise exception using errcode = '22023', message = 'Référence de commande incompatible avec la dotation.';
    end if;
    -- An aggregated line may have no single lot. In that case its designation
    -- must still exist in authorized stock or the vessel's reference list.
    if (input.item_id is not null or input.catalog_code is null) and not exists (
      select 1 from pharmacy_private.orderable_stock s
      where s.company_id = c and s.vessel_id = p_vessel_id and s.dotation_key = input.dotation_key
        and s.medical_section = input.medical_section and s.catalog_code is not distinct from input.catalog_code
        and (input.item_id is null or s.item_id = input.item_id)
        and name_key in (pharmacy_private.designation_key(s.designation), pharmacy_private.designation_key(s.effective_designation))
    ) and not (input.item_id is null and exists (
      select 1 from jsonb_array_elements(ctx->'requirements') r
      where r->>'dotation_key' = input.dotation_key and r->>'medical_section' = input.medical_section
        and r->>'catalog_code' is null and r->>'designation_key' = name_key
    )) then
      raise exception using errcode = '40001', message = 'Un article a changé. Rouvrez le bon de commande.';
    end if;
    insert into pharmacy_private.order_lines(batch, position, line) values (batch.id, position, entry);
  end loop;
end;
$$;

create function public.record_pharmacy_order(p_vessel_id bigint, p_batch_id uuid, p_issued_on date, p_lines jsonb)
returns void language sql security invoker set search_path = '' as $$
  select pharmacy_private.record_order(p_vessel_id, p_batch_id, p_issued_on, p_lines);
$$;
revoke all on function pharmacy_private.record_order(bigint,uuid,date,jsonb),
  public.record_pharmacy_order(bigint,uuid,date,jsonb) from public, anon, authenticated, service_role;
grant execute on function pharmacy_private.record_order(bigint,uuid,date,jsonb),
  public.record_pharmacy_order(bigint,uuid,date,jsonb) to authenticated;

create function pharmacy_private.receive_order(p_vessel_id bigint, p_order_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c bigint := public.current_planning_company_id();
  received timestamptz;
begin
  if not coalesce(pharmacy_private.can_manage(c, p_vessel_id), false) then
    raise exception using errcode = '42501', message = 'Réception non autorisée pour ce navire.';
  end if;
  select l.received_at into received from pharmacy_private.order_lines l
    join pharmacy_private.order_batches b on b.id = l.batch
    where l.id = p_order_id and b.vessel_id = p_vessel_id and b.company_id = c for update of l;
  if not found then
    raise exception using errcode = '42501', message = 'Ligne de commande inaccessible.';
  end if;
  if received is null then
    update pharmacy_private.order_lines set received_at = clock_timestamp(), received_by = auth.uid() where id = p_order_id;
  end if;
end;
$$;

create function public.receive_pharmacy_order(p_vessel_id bigint, p_order_id bigint)
returns void language sql security invoker set search_path = '' as $$
  select pharmacy_private.receive_order(p_vessel_id, p_order_id);
$$;
revoke all on function pharmacy_private.receive_order(bigint,bigint),
  public.receive_pharmacy_order(bigint,bigint) from public, anon, authenticated, service_role;
grant execute on function pharmacy_private.receive_order(bigint,bigint),
  public.receive_pharmacy_order(bigint,bigint) to authenticated;

notify pgrst, 'reload schema';
