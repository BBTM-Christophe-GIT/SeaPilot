-- Planning exports must work even when the organisation chart is disabled.
-- Keep a single SELECT policy and preserve existing directory permissions.
alter policy people_directory_aliases_read on private.people_directory_aliases
using (
  (company_id = (select public.current_planning_company_id())
    and public.has_company_role(company_id, array['admin', 'direction', 'armement']))
  or public.organigramme_has_access(company_id)
);

create view public.planning_boarding_certificate_aliases with (security_invoker = true) as
select a.alias_person_id, a.canonical_person_id
from private.people_directory_aliases a
join public.people legacy on legacy.company_id = a.company_id and legacy.id = a.alias_person_id
join public.people canonical on canonical.company_id = a.company_id and canonical.id = a.canonical_person_id
where a.company_id = (select public.current_planning_company_id())
  and public.has_company_role(a.company_id, array['admin', 'direction', 'armement']);

revoke all on public.planning_boarding_certificate_aliases from public, anon, authenticated;
grant select on public.planning_boarding_certificate_aliases to authenticated;
