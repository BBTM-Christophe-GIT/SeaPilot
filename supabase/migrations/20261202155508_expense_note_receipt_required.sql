create function private.require_expense_note_receipt()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception 'Ajoutez au moins un justificatif avant d’émettre la note.' using errcode = '23514';
end;
$$;

revoke all on function private.require_expense_note_receipt() from public, anon, authenticated;

-- PostgreSQL runs same-kind triggers by name, so prepare_expense_note still checks the archived PDF first.
create trigger require_expense_note_receipt
before update of status on public.expense_notes
for each row
when (old.status = 'preparing' and new.status = 'issued' and new.receipt_count = 0)
execute function private.require_expense_note_receipt();
