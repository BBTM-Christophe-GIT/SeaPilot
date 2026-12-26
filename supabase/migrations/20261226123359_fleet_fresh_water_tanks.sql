-- BBTM capacity plans. These are capacities only, never initial readings.
-- The UUIDs are also the permanent identities used by the sounding histories.
with planned(vessel_id, vessel_name, tanks) as (values
  (1, 'GOURY', '[
    {"id":"2b52bff4-7466-4f9d-934b-0fac7abf7e89","name":"Eau douce machine 50-P","capacityLiters":8090,"showInSoutes":true},
    {"id":"94fd788c-a7d5-4703-be37-fe58fde86f3b","name":"Eau douce machine 50-S","capacityLiters":7920,"showInSoutes":true},
    {"id":"1e636d8d-83c2-4cf0-99e1-e0612fd014a6","name":"Eau douce du pic avant 10-C","capacityLiters":10150,"showInSoutes":true}
  ]'::jsonb),
  (2, 'LE ROZEL', '[
    {"id":"3d61fc0c-8596-4b5b-92c9-4e4635229615","name":"Eau douce avant FW","capacityLiters":4431,"showInSoutes":true}
  ]'::jsonb),
  -- D-5-2 gives only the ship total. Do not assign it to a physical plate.
  (3, 'KROKDUR', '[
    {"id":"1c1ca6a9-ed64-4c26-a13a-1e809a724ec2","name":"Réserve totale d’eau douce","capacityLiters":150,"showInSoutes":true}
  ]'::jsonb),
  (11, 'LANDEMER', '[
    {"id":"d40962d0-7770-48e0-a679-618c3661a81b","name":"Eau douce","capacityLiters":2425,"showInSoutes":true}
  ]'::jsonb),
  (349, 'L''ILE DE FRANCE', '[
    {"id":"8818c207-2616-4c1d-b1a9-2ae1185a9e26","name":"Caisse à eau douce arrière tribord ED5","capacityLiters":1000,"showInSoutes":true},
    {"id":"48901773-e201-41e7-b453-5ef8e99966b5","name":"Caisse à eau douce arrière bâbord ED6","capacityLiters":1000,"showInSoutes":true}
  ]'::jsonb)
), fleet as materialized (
  select v.id, v.name, v.capacity_sections
  from public.vessels v join public.companies c on c.id = v.company_id
  where c.id = 1 and c.code = 'bbtm' and v.active and v.asset_kind = 'vessel'
    and v.id in (1, 2, 3, 4, 11, 349)
  for update of v
), changes as (
  -- Skip a vessel if someone configured its sections since the plan review.
  select v.id, jsonb_build_array(jsonb_build_object('name', 'Eau douce', 'tanks', p.tanks)) as sections
  from fleet v join planned p on p.vessel_id = v.id and p.vessel_name = v.name
  where v.capacity_sections = '[]'::jsonb
  union all
  -- SUROIT already owns Tank 6. Flip just its display flag, preserving the
  -- original UUID, section label, ordering, other tanks and all saved levels.
  select v.id, jsonb_set(v.capacity_sections,
    array[(s.pos - 1)::text, 'tanks', (t.pos - 1)::text, 'showInSoutes'], 'true'::jsonb, false)
  from fleet v
  cross join lateral jsonb_array_elements(v.capacity_sections) with ordinality s(section, pos)
  cross join lateral jsonb_array_elements(s.section->'tanks') with ordinality t(tank, pos)
  where v.id = 4 and v.name = 'SUROIT' and s.section->>'name' = 'Eau Douce'
    and t.tank = '{"id":"2dd2c030-42ab-4b26-a648-a01605789bd5","name":"Tank 6","capacityLiters":14782,"showInSoutes":false}'::jsonb
)
update public.vessels v
set capacity_sections = changes.sections, updated_at = statement_timestamp()
from changes where v.id = changes.id;
