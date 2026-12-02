begin;

alter table public.vessels
  add column if not exists contact_phone text,
  add column if not exists contact_email text;

comment on column public.vessels.contact_phone is 'Operational contact number of the vessel.';
comment on column public.vessels.contact_email is 'Operational contact email address of the vessel.';

update public.vessels vessel
set contact_phone = coalesce(vessel.contact_phone, '+33 (0)6 59 57 50 99'),
    contact_email = coalesce(vessel.contact_email, 'landemer@bbtm.fr')
from public.companies company
where company.id = vessel.company_id
  and company.code = 'bbtm'
  and vessel.asset_kind = 'vessel'
  and vessel.imo_number = '9059262'
  and (vessel.contact_phone is null or vessel.contact_email is null);

notify pgrst, 'reload schema';

commit;
