-- Reuse the legacy completeness checks for an issuer filing a saved copy.
-- This helper operates only on the supplied values and reads no case data.
create or replace function private.disciplinary_check_letter(case_data jsonb, saved_letter jsonb)
returns void language plpgsql immutable security invoker set search_path = '' as $$
declare
  field_name text;
begin
  if saved_letter is null then raise exception 'Générez le courrier avant de poursuivre.' using errcode = '23514'; end if;
  foreach field_name in array array['subject','body','date','employeeName','address','emitterName','emitterFunction','signatureDataUrl'] loop
    if coalesce(length(btrim(regexp_replace(saved_letter->>field_name, '<[^>]*>', '', 'g'))), 0) = 0 then
      raise exception 'Courrier incomplet : %.', field_name using errcode = '23514';
    end if;
  end loop;
  foreach field_name in array array['facts','evidence','rules','factsOn','knownOn'] loop
    if coalesce(length(btrim(regexp_replace(case_data->>field_name, '<[^>]*>', '', 'g'))), 0) = 0 then
      raise exception 'Préparation incomplète : %.', field_name using errcode = '23514';
    end if;
  end loop;
  if (saved_letter->>'reviewedForm')::jsonb is distinct from case_data then
    raise exception 'La préparation a changé. Actualisez le courrier avant de poursuivre.' using errcode = '23514';
  end if;
  if coalesce(saved_letter->>'signatureDataUrl', '') !~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$' then
    raise exception 'Signature PNG ou JPEG requise.' using errcode = '23514';
  end if;
  if coalesce(saved_letter->>'kind', '') not in ('convocation', 'notification', 'conservatoire')
      or saved_letter->>'body' ~ '\[[^]]+\]' then
    raise exception 'Complétez le modèle avant de poursuivre.' using errcode = '23514';
  end if;
end;
$$;
revoke all on function private.disciplinary_check_letter(jsonb,jsonb) from public, anon;
grant execute on function private.disciplinary_check_letter(jsonb,jsonb) to authenticated;

-- Keep older validated snapshots available. A new copy must match the exact
-- saved version (including its issuer's signature) and does not lock the case.
create or replace function public.disciplinary_document_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  saved_data jsonb;
begin
  if new.kind <> 'letter' or exists (
    select 1 from public.disciplinary_validated_letters l
    where l.case_id = new.case_id and l.letter = new.letter_snapshot
  ) then return new; end if;

  select c.data into saved_data from public.disciplinary_cases c
  where c.id = new.case_id and c.workflow_status = 'draft' and c.issuer_id = auth.uid()
    and (c.letter = new.letter_snapshot
      or c.letter_drafts->(new.letter_snapshot->>'kind') = new.letter_snapshot);
  if not found then
    raise exception 'Seul l’émetteur peut classer la version enregistrée de ce courrier.' using errcode = '23514';
  end if;
  perform private.disciplinary_check_letter(saved_data, new.letter_snapshot);
  return new;
end;
$$;

-- The first step can be recorded with the new case. Later notes target either
-- an existing step or a saved draft, without amending the original event.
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
  issuer_fields jsonb;
  field_name text;
  draft_letter jsonb;
  other_drafts jsonb;
  draft jsonb;
  follow_up jsonb;
  event_detail jsonb;
  draft_id uuid;
  step_id uuid;
begin
  if actor is null then raise exception 'Session requise.' using errcode = '42501'; end if;
  if action is null or action not in ('create', 'save', 'issuer', 'validate', 'procedure') then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if payload is null or jsonb_typeof(payload) <> 'object' or octet_length(payload::text) > 6200000 then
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
  other_drafts := coalesce(payload->'letter_drafts', c.letter_drafts);
  if action = 'save' or (action = 'create' and (draft_letter is not null or other_drafts <> '{}'::jsonb)) then
    if actor <> c.issuer_id then
      raise exception 'Seul l’émetteur peut modifier le brouillon.' using errcode = '42501';
    end if;
    if jsonb_typeof(payload->'data') is distinct from 'object'
        or jsonb_typeof(other_drafts) <> 'object'
        or (draft_letter is not null and coalesce(draft_letter->>'kind', '') not in ('convocation', 'notification', 'conservatoire')) then
      raise exception 'Brouillon invalide.' using errcode = '23514';
    end if;
    -- Older clients send only the active letter. Preserve the previous one
    -- on a type change and refuse to silently overwrite a hidden draft.
    if not (payload ? 'letter_drafts') and c.letter is not null
        and (c.letter->>'kind') is distinct from (draft_letter->>'kind') then
      other_drafts := other_drafts || jsonb_build_object(c.letter->>'kind', c.letter);
    end if;
    if other_drafts ? (draft_letter->>'kind') then
      raise exception 'Un autre brouillon de ce type existe déjà. Actualisez le dossier.' using errcode = '23514';
    end if;
    for field_name, draft in select key, value from jsonb_each(other_drafts) loop
      if field_name not in ('convocation', 'notification', 'conservatoire')
          or draft->>'kind' is distinct from field_name then
        raise exception 'Type de brouillon invalide.' using errcode = '23514';
      end if;
      other_drafts := jsonb_set(other_drafts, array[field_name], draft || jsonb_build_object('emitterName', actor_name));
    end loop;
    if draft_letter is not null then
      draft_letter := draft_letter || jsonb_build_object('emitterName', actor_name);
    end if;
    update public.disciplinary_cases
    set data = payload->'data', letter = draft_letter, letter_drafts = other_drafts, workflow_status = 'draft'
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
    issuer_fields := jsonb_build_object(
      'emitterName', issuer->>'name', 'emitterFunction', issuer->>'function', 'signatureDataUrl', ''
    );
    update public.disciplinary_cases
    set issuer_id = new_issuer, workflow_status = 'draft',
        letter = letter || issuer_fields,
        letter_drafts = coalesce((
          select jsonb_object_agg(key, value || issuer_fields) from jsonb_each(c.letter_drafts)
        ), '{}'::jsonb)
    where id = c.id returning * into c;
    perform private.disciplinary_notify(c.id, new_issuer, 'Vous êtes désormais l’émetteur du courrier disciplinaire');

  elsif action = 'validate' then
    if actor <> c.issuer_id then
      raise exception 'Seul l’émetteur peut valider le courrier.' using errcode = '42501';
    end if;
    perform private.disciplinary_check_letter(c.data, c.letter);
    update public.disciplinary_cases
    set workflow_status = 'validated', validated_by = actor, validated_at = clock_timestamp()
    where id = c.id returning * into c;
  end if;

  if action <> 'procedure' then
    insert into public.disciplinary_events(case_id, actor_id, actor_name, kind, detail)
    values (c.id, actor, actor_name, action,
      case when action = 'issuer' then jsonb_build_object('issuer_name', issuer->>'name')
           else '{}'::jsonb end)
    returning id into draft_id;
  end if;

  follow_up := case when action = 'procedure' then payload
                    when action in ('create', 'save') then payload->'follow_up' end;
  if follow_up is not null then
    if jsonb_typeof(follow_up) <> 'object'
        or coalesce(follow_up->>'step', '') not in ('note','facts','summons_sent','interview','notification_sent','sanction_started','sanction_ended','closed')
        or coalesce(follow_up->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
        or length(coalesce(follow_up->>'note', '')) > 5000 then
      raise exception 'Étape de procédure invalide.' using errcode = '23514';
    end if;
    perform (follow_up->>'date')::date;
    if follow_up->>'step' = 'note' and (jsonb_typeof(follow_up->'note') is distinct from 'string'
        or follow_up->>'note' !~ '[^[:space:]]') then
      raise exception 'Saisissez une note de suivi.' using errcode = '23514';
    end if;
    event_detail := jsonb_build_object('step', follow_up->>'step', 'date', follow_up->>'date', 'note', follow_up->>'note');
    if follow_up ? 'step_id' then
      select e.id into step_id from public.disciplinary_events e
      where e.case_id = c.id and e.kind = 'procedure' and e.detail->>'step' <> 'note'
        and e.id::text = lower(follow_up->>'step_id');
      if step_id is null or follow_up->>'step' <> 'note' or follow_up ? 'draft_id' then
        raise exception 'Étape de rattachement invalide.' using errcode = '23514';
      end if;
      event_detail := event_detail || jsonb_build_object('step_id', step_id);
    elsif follow_up ? 'draft_id' then
      select e.id into draft_id from public.disciplinary_events e
      where e.case_id = c.id and e.kind in ('save', 'create') and e.id::text = lower(follow_up->>'draft_id');
      if draft_id is null or follow_up->>'step' <> 'note' then
        raise exception 'Brouillon de rattachement invalide.' using errcode = '23514';
      end if;
    end if;
    -- An unqualified note belongs to its own create/save event.
    if follow_up->>'step' = 'note' and draft_id is not null and step_id is null then
      event_detail := event_detail || jsonb_build_object('draft_id', draft_id);
    end if;

    insert into public.disciplinary_events(case_id, actor_id, actor_name, kind, detail)
    values (c.id, actor, actor_name, 'procedure', event_detail);
  end if;
  return to_jsonb(c);
end;
$$;
