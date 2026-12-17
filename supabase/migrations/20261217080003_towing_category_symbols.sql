-- The company catalogue is shared. Each plan version keeps the symbols it used.
create table public.towing_category_symbols (
  company_id bigint not null references public.companies(id) on delete cascade,
  category text not null check (category ~ '^(lifting|towing):[a-zA-Z0-9_-]{1,128}$'),
  symbol text not null check (symbol in ('default','bridle','shackle','wire','line','dyneema','chain','hook','plate')),
  primary key (company_id, category)
);

alter table public.towing_category_symbols enable row level security;
revoke all on public.towing_category_symbols from public, anon, authenticated;
grant select, insert, update on public.towing_category_symbols to authenticated;
create policy towing_category_symbols_admin on public.towing_category_symbols
  for all to authenticated
  using (company_id = (select public.current_planning_company_id()) and (select public.has_role('admin')))
  with check (company_id = (select public.current_planning_company_id()) and (select public.has_role('admin')));

notify pgrst, 'reload schema';
