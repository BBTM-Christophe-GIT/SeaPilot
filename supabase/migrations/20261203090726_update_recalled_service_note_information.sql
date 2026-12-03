-- Corrections made from the recalled-note editor must not change a note that
-- another manager has since republished or edited.
create function private.update_recalled_service_note_information(
  p_note_id bigint,
  p_subject text,
  p_body text,
  p_authored_on date,
  p_author_display_name text,
  p_expected_updated_at timestamptz
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_company_id bigint := public.current_planning_company_id();
  target_status text;
  target_updated_at timestamptz;
begin
  if public.has_company_role(target_company_id, array['admin', 'direction']) is not true then
    raise exception using errcode = '42501', message = 'SERVICE_NOTE_INFORMATION_UPDATE_FORBIDDEN.';
  end if;

  select note.status, note.updated_at into target_status, target_updated_at
  from public.qhse_service_notes note
  where note.id = p_note_id and note.company_id = target_company_id
  for update;

  if not found then
    raise exception using errcode = '42501', message = 'SERVICE_NOTE_INFORMATION_UPDATE_FORBIDDEN.';
  end if;
  if target_status <> 'recalled' then
    raise exception using errcode = '23514', message = 'SERVICE_NOTE_UPDATE_RECALLED_ONLY.';
  end if;
  if target_updated_at is distinct from p_expected_updated_at then
    raise exception using errcode = 'PT409', message = 'SERVICE_NOTE_UPDATE_STALE.';
  end if;

  return public.update_service_note_information(p_note_id, p_subject, p_body, p_authored_on, p_author_display_name);
end;
$$;

create function public.update_recalled_service_note_information(
  p_note_id bigint,
  p_subject text,
  p_body text,
  p_authored_on date,
  p_author_display_name text,
  p_expected_updated_at timestamptz
)
returns bigint
language sql
security invoker
set search_path = ''
as $$
  select private.update_recalled_service_note_information(
    p_note_id, p_subject, p_body, p_authored_on, p_author_display_name, p_expected_updated_at
  );
$$;

revoke all on function private.update_recalled_service_note_information(bigint, text, text, date, text, timestamptz),
  public.update_recalled_service_note_information(bigint, text, text, date, text, timestamptz)
  from public, anon, authenticated;
grant execute on function private.update_recalled_service_note_information(bigint, text, text, date, text, timestamptz),
  public.update_recalled_service_note_information(bigint, text, text, date, text, timestamptz)
  to authenticated;

notify pgrst, 'reload schema';
