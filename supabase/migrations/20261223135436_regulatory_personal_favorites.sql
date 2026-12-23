-- Favorites are personal preferences. They do not modify links or reviews.
create table public.regulatory_favorites (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  text_id uuid not null references public.regulatory_texts(id) on delete cascade,
  primary key (user_id, text_id)
);
create index regulatory_favorites_text_idx on public.regulatory_favorites(text_id);

-- The source's RLS checks active membership, company, parent, category and
-- deletion status. Losing access to it immediately hides the preference too.
alter table public.regulatory_favorites enable row level security;
create policy regulatory_favorites_own on public.regulatory_favorites for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.regulatory_texts t where t.id = text_id
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.regulatory_texts t where t.id = text_id
  ));
revoke all on public.regulatory_favorites from public, anon, authenticated;
grant select, insert(text_id), delete on public.regulatory_favorites to authenticated;

create function public.set_regulatory_favorite(p_text_id uuid, p_favorite boolean)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if p_text_id is null or p_favorite is null then
    raise exception 'Le lien et le choix du favori sont obligatoires.' using errcode = '22023';
  end if;
  if auth.uid() is null or not exists (
    select 1 from public.regulatory_texts t where t.id = p_text_id
  ) then
    raise exception 'Ce lien réglementaire est inaccessible.' using errcode = '42501';
  end if;
  if p_favorite then
    insert into public.regulatory_favorites(text_id) values (p_text_id)
    on conflict (user_id, text_id) do nothing;
  else
    delete from public.regulatory_favorites where user_id = auth.uid() and text_id = p_text_id;
  end if;
  return p_favorite;
end $$;
revoke all on function public.set_regulatory_favorite(uuid, boolean) from public, anon;
grant execute on function public.set_regulatory_favorite(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
