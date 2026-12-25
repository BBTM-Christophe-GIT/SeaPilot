-- No backfill. The signing RPC locks the reviewed revision and checks its version,
-- captain, permissions and HR signature. Validate only the resulting transition.
-- Parse unzoned vessel timestamps consistently even if the RPC session runs in UTC.
alter function sea_operation_private.validate_draft(jsonb, boolean) set timezone = 'Europe/Paris';

create function sea_operation_private.route_instant(p_value text, p_anchor timestamptz, p_direction integer)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  day date;
  candidate timestamptz;
begin
  if p_value ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and p_anchor is not null then
    -- A legacy clock reading belongs to the nearest compatible Paris day in
    -- the requested direction. Never advance UTC by 24 hours across DST.
    day := (p_anchor at time zone 'Europe/Paris')::date;
    candidate := sea_operation_private.capture_eta_utc(to_char(day, 'YYYY-MM-DD') || 'T' || p_value);
    if (p_direction = 1 and candidate < p_anchor) or (p_direction = -1 and candidate > p_anchor) then
      candidate := sea_operation_private.capture_eta_utc(to_char(day + p_direction, 'YYYY-MM-DD') || 'T' || p_value);
    end if;
    return candidate;
  end if;
  if p_value is null or p_value !~ '^[1-9]\d{3}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]((0\d|1[0-3]):[0-5]\d|14:00))?$' then
    return null;
  end if;
  if p_value ~ '(Z|[+-]\d\d:\d\d)$' then return p_value::timestamptz; end if;
  candidate := sea_operation_private.capture_eta_utc(left(p_value, 16));
  return candidate + (p_value::timestamp - left(p_value, 16)::timestamp);
exception when invalid_datetime_format or datetime_field_overflow then return null;
end;
$$;

create function sea_operation_private.guard_reviewed_signature() returns trigger
language plpgsql set search_path = '' as $$
declare
  points jsonb := new.draft->'waypoints';
  waypoint jsonb;
  arrival timestamptz;
  anchor timestamptz;
  instants timestamptz[] := '{}';
  position integer;
begin
  -- The existing signing RPC always records the real HR signatory on older,
  -- unlinked forms. No other change, including one made by a BEFORE trigger,
  -- may silently replace the reviewed forecast, draught, threshold or decision.
  if (new.draft #- '{vessel,captainName}' #- '{signature,captainName}') is distinct from
     (old.draft #- '{vessel,captainName}' #- '{signature,captainName}') then
    raise exception 'La fiche a changé. Enregistrez puis vérifiez de nouveau le brouillon avant de signer.' using errcode = '40001';
  end if;
  if new.draft->>'decision' is distinct from 'GO' then return new; end if;

  anchor := sea_operation_private.route_instant(new.draft#>>'{vessel,etd}', null, 1);
  arrival := sea_operation_private.route_instant(new.draft#>>'{vessel,eta}', null, -1);
  if anchor is null or arrival is null or anchor > arrival then
    raise exception 'Vérifiez les dates et heures de départ et d’arrivée (heure de Paris).' using errcode = '22023';
  end if;
  for position in 1..jsonb_array_length(points) loop
    waypoint := points->(position - 1);
    if sea_operation_private.capture_coordinate(waypoint->>'latitude', 'latitude') is null
      or sea_operation_private.capture_coordinate(waypoint->>'longitude', 'longitude') is null then
      raise exception 'Coordonnées invalides au point n° %.', position using errcode = '22023';
    end if;
    instants[position] := sea_operation_private.route_instant(waypoint->>'eta', anchor, 1);
    if instants[position] is null or instants[position] < anchor or instants[position] > arrival then
      raise exception 'Vérifiez la date et l’heure du point n° %. Après minuit, précisez le jour suivant.', position using errcode = '22023';
    end if;
    anchor := instants[position];
  end loop;
  -- Reverse pass disambiguates legacy HH:mm in multi-day itineraries.
  anchor := arrival;
  for position in reverse jsonb_array_length(points)..1 loop
    waypoint := points->(position - 1);
    if length(waypoint->>'eta') = 5 and sea_operation_private.route_instant(waypoint->>'eta', anchor, -1)
        is distinct from instants[position] then
      raise exception 'Précisez la date de passage au point n° %.', position using errcode = '22023';
    end if;
    anchor := instants[position];
  end loop;
  return new;
end;
$$;

revoke all on function sea_operation_private.guard_reviewed_signature(),
  sea_operation_private.route_instant(text, timestamptz, integer) from public, anon, authenticated, service_role;
create trigger sea_operations_reviewed_signature after update of status on public.sea_operations
  for each row when (old.status = 'draft' and new.status = 'signed')
  execute function sea_operation_private.guard_reviewed_signature();
