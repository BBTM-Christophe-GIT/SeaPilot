-- Expand only the reason constraint. Identify the original unnamed CHECK by
-- its expression, since PostgreSQL assigns numbered names to data checks.
do $migration$
declare
  reason_check name;
begin
  select conname into strict reason_check
  from pg_constraint
  where conrelid = 'public.disciplinary_cases'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%->> ''reason''%'
    and pg_get_constraintdef(oid) like '%''stupefiants_averes''%';
  execute format('alter table public.disciplinary_cases drop constraint %I', reason_check);
  alter table public.disciplinary_cases add constraint disciplinary_cases_reason_check
    check (data->>'reason' in (
      'stupefiants_averes', 'alcool_avere', 'impregnation_presumee', 'ivresse_manifeste', 'comportement_evocateur',
      'vol', 'harcelement_moral', 'harcelement_sexuel', 'violences', 'voies_de_fait', 'desobeissance',
      'absence_irreguliere', 'securite', 'degradation', 'trafic', 'introduction_alcool', 'introduction_stupefiants',
      'non_respect_consigne', 'ordre_public', 'autre'
    ));
end;
$migration$;

-- Keep the existing RPC signatures, grants, case guards and snapshot triggers.
-- Legacy reviews and participants remain historical records. An in_review
-- letter is an editable draft until saved, reassigned or validated by its issuer.
create or replace function private.disciplinary_mutate(
  action text, target_case uuid, expected_version timestamptz, payload jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.disciplinary_cases%rowtype;
  actor uuid := auth.uid();
  actor_name text;
  new_issuer uuid;
  directory jsonb;
  issuer jsonb;
  field_name text;
  draft_letter jsonb;
begin
  if actor is null then raise exception 'Session requise.' using errcode = '42501'; end if;
  if action is null or action not in ('create', 'save', 'issuer', 'validate', 'procedure') then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or octet_length(payload::text) > 2200000 then
    raise exception 'Données invalides.' using errcode = '23514';
  end if;

  if action = 'create' then
    c.company_id := (payload->>'company_id')::bigint;
    if not private.disciplinary_user_allowed(actor, c.company_id) then
      raise exception 'Accès refusé.' using errcode = '42501';
    end if;
    new_issuer := coalesce((payload->>'issuer_id')::uuid, actor);
    if not private.disciplinary_user_allowed(new_issuer, c.company_id) then
      raise exception 'Émetteur non autorisé.' using errcode = '42501';
    end if;
    insert into public.disciplinary_cases(id, company_id, person_id, data, issuer_id)
    values (target_case, c.company_id, (payload->>'person_id')::bigint, payload->'data', new_issuer)
    returning * into c;
  else
    select * into c from public.disciplinary_cases where id = target_case for update;
    if not found or not private.disciplinary_user_allowed(actor, c.company_id)
        or not public.disciplinary_has_access(c.company_id) then
      raise exception 'Dossier inaccessible.' using errcode = '42501';
    end if;
    if action <> 'procedure' then
      if expected_version is distinct from c.updated_at then
        raise exception 'Le dossier a changé. Actualisez-le avant de poursuivre.' using errcode = '40001';
      end if;
      if c.workflow_status = 'validated' then
        raise exception 'Le courrier est validé et verrouillé.' using errcode = '23514';
      end if;
    end if;
  end if;

  directory := private.disciplinary_directory(c.company_id);
  select value->>'name' into actor_name from jsonb_array_elements(directory) where value->>'id' = actor::text;
  if action = 'create' and new_issuer <> actor then
    perform private.disciplinary_notify(c.id, new_issuer, 'Un dossier disciplinaire vous a été attribué');
  end if;

  draft_letter := nullif(payload->'letter', 'null'::jsonb);
  if action = 'save' or (action = 'create' and draft_letter is not null) then
    if actor <> c.issuer_id then
      raise exception 'Seul l’émetteur peut modifier le brouillon.' using errcode = '42501';
    end if;
    if jsonb_typeof(payload->'data') is distinct from 'object'
        or (draft_letter is not null and jsonb_typeof(draft_letter) <> 'object') then
      raise exception 'Brouillon invalide.' using errcode = '23514';
    end if;
    if draft_letter is not null then
      draft_letter := jsonb_set(draft_letter, '{emitterName}', to_jsonb(actor_name));
    end if;
    update public.disciplinary_cases
    set data = payload->'data', letter = draft_letter, workflow_status = 'draft'
    where id = c.id returning * into c;

  elsif action = 'issuer' then
    if actor <> c.issuer_id and not exists (
      select 1 from public.user_roles where user_id = actor and company_id = c.company_id and role_key = 'admin'
    ) then
      raise exception 'Changement d’émetteur réservé à l’émetteur actuel ou à Administration.' using errcode = '42501';
    end if;
    new_issuer := (payload->>'issuer_id')::uuid;
    if new_issuer = c.issuer_id then
      raise exception 'Cet utilisateur est déjà l’émetteur.' using errcode = '23514';
    end if;
    if not private.disciplinary_user_allowed(new_issuer, c.company_id) then
      raise exception 'Émetteur non autorisé.' using errcode = '42501';
    end if;
    select value into issuer from jsonb_array_elements(directory) where value->>'id' = new_issuer::text;
    update public.disciplinary_cases
    set issuer_id = new_issuer, workflow_status = 'draft',
        letter = case when letter is null then null else letter || jsonb_build_object(
          'emitterName', issuer->>'name', 'emitterFunction', issuer->>'function', 'signatureDataUrl', ''
        ) end
    where id = c.id returning * into c;
    perform private.disciplinary_notify(c.id, new_issuer, 'Vous êtes désormais l’émetteur du courrier disciplinaire');

  elsif action = 'validate' then
    if actor <> c.issuer_id then
      raise exception 'Seul l’émetteur peut valider le courrier.' using errcode = '42501';
    end if;
    if c.letter is null then raise exception 'Générez le courrier avant validation.' using errcode = '23514'; end if;
    foreach field_name in array array['subject','body','date','employeeName','address','emitterName','emitterFunction','signatureDataUrl'] loop
      if coalesce(length(btrim(regexp_replace(c.letter->>field_name, '<[^>]*>', '', 'g'))), 0) = 0 then
        raise exception 'Courrier incomplet : %.', field_name using errcode = '23514';
      end if;
    end loop;
    foreach field_name in array array['facts','evidence','rules','factsOn','knownOn'] loop
      if coalesce(length(btrim(regexp_replace(c.data->>field_name, '<[^>]*>', '', 'g'))), 0) = 0 then
        raise exception 'Préparation incomplète : %.', field_name using errcode = '23514';
      end if;
    end loop;
    if (c.letter->>'reviewedForm')::jsonb is distinct from c.data then
      raise exception 'La préparation a changé. Actualisez le courrier avant validation.' using errcode = '23514';
    end if;
    if coalesce(c.letter->>'signatureDataUrl', '') !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' then
      raise exception 'Signature PNG ou JPEG requise.' using errcode = '23514';
    end if;
    if coalesce(c.letter->>'kind', '') not in ('convocation', 'notification', 'conservatoire')
        or c.letter->>'body' ~ '\[[^]]+\]' then
      raise exception 'Complétez le modèle avant validation.' using errcode = '23514';
    end if;
    update public.disciplinary_cases
    set workflow_status = 'validated', validated_by = actor, validated_at = clock_timestamp()
    where id = c.id returning * into c;

  elsif action = 'procedure' then
    if coalesce(payload->>'step', '') not in ('facts','summons_sent','interview','notification_sent','sanction_started','sanction_ended','closed')
        or coalesce(payload->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$' or length(coalesce(payload->>'note', '')) > 5000 then
      raise exception 'Étape de procédure invalide.' using errcode = '23514';
    end if;
    perform (payload->>'date')::date;
  end if;

  insert into public.disciplinary_events(case_id, actor_id, actor_name, kind, detail)
  values (c.id, actor, actor_name, action,
    case when action = 'procedure' then jsonb_build_object('step', payload->>'step', 'date', payload->>'date', 'note', payload->>'note')
         when action = 'issuer' then jsonb_build_object('issuer_name', issuer->>'name')
         else '{}'::jsonb end);
  return to_jsonb(c);
end;
$$;

-- Filter before LIMIT so obsolete requests cannot crowd out active assignments.
create or replace function public.disciplinary_bell_notifications()
returns table(id uuid, case_id uuid, title text, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select n.id, n.case_id, n.title, n.created_at
  from public.disciplinary_notifications n
  join public.disciplinary_cases c on c.id = n.case_id and c.issuer_id = n.recipient_id
  where n.recipient_id = auth.uid() and n.read_at is null and c.company_id = public.current_planning_company_id()
    and n.title in ('Un dossier disciplinaire vous a été attribué', 'Vous êtes désormais l’émetteur du courrier disciplinaire')
  order by n.created_at desc limit 100;
$$;
