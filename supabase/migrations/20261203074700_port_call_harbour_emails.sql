-- Company-owned contacts for the ports selected in an escale.
create table private.port_call_harbour_emails (
  company_id bigint not null default public.current_planning_company_id() references public.companies(id),
  port_key text not null,
  email text not null,
  primary key (company_id, port_key),
  constraint port_call_harbour_email_port_check check (
    char_length(port_key) between 1 and 200
    and port_key = lower(btrim(port_key))
    and port_key !~ '[[:cntrl:]]'
  ),
  constraint port_call_harbour_email_address_check check (
    char_length(email) <= 254
    and char_length(split_part(email, '@', 1)) <= 64
    and email collate pg_catalog."C" ~* $email$^[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_\x60{|}~-]+)*@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$$email$
  )
);

alter table private.port_call_harbour_emails enable row level security;
revoke all on table private.port_call_harbour_emails from public, anon, authenticated;
grant select on table private.port_call_harbour_emails to authenticated;
grant insert (port_key, email), update (email) on table private.port_call_harbour_emails to authenticated;

create function private.port_call_harbour_email_access(p_company_id bigint)
returns boolean language sql stable security invoker set search_path = '' as $$
  select public.user_belongs_to_company(p_company_id)
    and exists (
      select 1
      from public.user_roles actor_role
      join public.role_module_permissions permission
        on permission.role_key = actor_role.role_key
      where actor_role.user_id = (select auth.uid())
        and actor_role.company_id = p_company_id
        and actor_role.role_key in ('admin', 'direction', 'armement', 'capitaine', 'marin')
        and permission.module_key = 'portCalls'
        and permission.is_visible
    );
$$;

create policy port_call_harbour_email_company_access on private.port_call_harbour_emails
  for all to authenticated
  using (company_id = (select public.current_planning_company_id())
    and (select private.port_call_harbour_email_access(public.current_planning_company_id())))
  with check (company_id = (select public.current_planning_company_id())
    and (select private.port_call_harbour_email_access(public.current_planning_company_id())));

create function public.port_call_harbour_email(p_port_key text)
returns text language sql stable security invoker set search_path = '' as $$
  select contact.email
  from private.port_call_harbour_emails contact
  where contact.company_id = (select public.current_planning_company_id())
    and contact.port_key = lower(btrim(p_port_key));
$$;

create function public.save_port_call_harbour_email(p_port_key text, p_email text)
returns text language sql security invoker set search_path = '' as $$
  insert into private.port_call_harbour_emails (port_key, email)
  values (lower(btrim(p_port_key)), btrim(p_email))
  on conflict (company_id, port_key) do update set email = excluded.email
  returning email;
$$;

revoke all on function private.port_call_harbour_email_access(bigint),
  public.port_call_harbour_email(text), public.save_port_call_harbour_email(text, text)
  from public, anon, authenticated;
grant execute on function private.port_call_harbour_email_access(bigint),
  public.port_call_harbour_email(text), public.save_port_call_harbour_email(text, text)
  to authenticated;

notify pgrst, 'reload schema';
