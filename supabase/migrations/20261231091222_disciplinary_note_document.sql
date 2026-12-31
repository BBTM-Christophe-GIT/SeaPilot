-- Store only the ID of an existing document of this case. The client must
-- request a fresh URL with its own permissions when opening the attachment.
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
  linked_document_id uuid;
  procedure_steps constant text[] := array['facts','summons_sent','interview','notification_sent','sanction_started','sanction_ended','closed'];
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
        or coalesce(follow_up->>'step', '') <> all(array_prepend('note', procedure_steps))
        or coalesce(follow_up->>'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
        or length(coalesce(follow_up->>'note', '')) > 5000 then
      raise exception 'Étape de procédure invalide.' using errcode = '23514';
    end if;
    perform (follow_up->>'date')::date;
    event_detail := jsonb_build_object('step', follow_up->>'step', 'date', follow_up->>'date', 'note', follow_up->>'note');
    if follow_up ? 'document_id' then
      select d.id into linked_document_id from public.disciplinary_documents d
      where d.case_id = c.id and d.id::text = lower(follow_up->>'document_id');
      if linked_document_id is null then
        raise exception 'Pièce jointe invalide pour ce dossier.' using errcode = '23514';
      end if;
      event_detail := event_detail || jsonb_build_object('document_id', linked_document_id);
    end if;
    if follow_up->>'step' = 'note' and (jsonb_typeof(follow_up->'note') is distinct from 'string'
        or (linked_document_id is null and follow_up->>'note' !~ '[^[:space:]]')) then
      raise exception 'Saisissez une note de suivi ou joignez un document.' using errcode = '23514';
    end if;
    -- A file can belong to a tab before that step has actually occurred.
    -- Such an event remains a note and must not advance the case status.
    if follow_up ? 'related_step' then
      if follow_up->>'step' <> 'note' or linked_document_id is null
          or follow_up ? 'step_id' or follow_up ? 'draft_id'
          or coalesce(follow_up->>'related_step', '') <> all(procedure_steps) then
        raise exception 'Étape de classement invalide.' using errcode = '23514';
      end if;
      event_detail := event_detail || jsonb_build_object('related_step', follow_up->>'related_step');
    elsif follow_up ? 'step_id' then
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
    if follow_up->>'step' = 'note' and draft_id is not null and step_id is null and not (follow_up ? 'related_step') then
      event_detail := event_detail || jsonb_build_object('draft_id', draft_id);
    end if;

    insert into public.disciplinary_events(case_id, actor_id, actor_name, kind, detail)
    values (c.id, actor, actor_name, 'procedure', event_detail);
  end if;
  return to_jsonb(c);
end;
$$;
