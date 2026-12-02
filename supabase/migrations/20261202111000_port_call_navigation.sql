insert into public.role_module_permissions (role_key, module_key, is_visible)
select key, 'portCalls', true
from public.roles
where key in ('admin', 'direction', 'armement', 'capitaine', 'marin')
on conflict (role_key, module_key) do nothing;
