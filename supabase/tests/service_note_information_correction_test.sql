begin;

select plan(34);

select has_function(
  'public',
  'update_service_note_information',
  array['bigint', 'text', 'text', 'date', 'text'],
  'the temporary information-correction RPC exists'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.update_service_note_information(bigint,text,text,date,text)',
    'execute'
  ),
  'authenticated clients can invoke the protected RPC'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.update_service_note_information(bigint,text,text,date,text)',
    'execute'
  ),
  'anonymous clients cannot invoke the RPC'
);

insert into auth.users (id, email)
values
  ('75000000-0000-0000-0000-000000000101', 'service-note-editor@example.invalid'),
  ('75000000-0000-0000-0000-000000000102', 'service-note-reader@example.invalid'),
  ('75000000-0000-0000-0000-000000000103', 'service-note-admin@example.invalid'),
  ('75000000-0000-0000-0000-000000000104', 'service-note-foreign@example.invalid');

insert into public.companies (code, name)
values ('service-note-edit-foreign', 'Autre société de recette');

insert into public.profiles (id, email, display_name, active_company_id)
select fixture.id, fixture.email, fixture.display_name, company.id
from (values
  ('75000000-0000-0000-0000-000000000101'::uuid, 'service-note-editor@example.invalid', 'Diane Direction', 'bbtm'),
  ('75000000-0000-0000-0000-000000000102'::uuid, 'service-note-reader@example.invalid', 'Marc Marin', 'bbtm'),
  ('75000000-0000-0000-0000-000000000103'::uuid, 'service-note-admin@example.invalid', 'Ari Admin', 'bbtm'),
  ('75000000-0000-0000-0000-000000000104'::uuid, 'service-note-foreign@example.invalid', 'Admin autre société', 'service-note-edit-foreign')
) fixture(id, email, display_name, company_code)
join public.companies company on company.code = fixture.company_code;

insert into public.company_memberships (company_id, user_id, active)
select profile.active_company_id, profile.id, true
from public.profiles profile
where profile.id::text like '75000000-0000-0000-0000-00000000010%'
on conflict (company_id, user_id) do update set active = true;

insert into public.user_roles (user_id, company_id, role_key)
select fixture.user_id, profile.active_company_id, fixture.role_key
from (values
  ('75000000-0000-0000-0000-000000000101'::uuid, 'direction'),
  ('75000000-0000-0000-0000-000000000102'::uuid, 'marin'),
  ('75000000-0000-0000-0000-000000000103'::uuid, 'admin'),
  ('75000000-0000-0000-0000-000000000104'::uuid, 'admin')
) fixture(user_id, role_key)
join public.profiles profile on profile.id = fixture.user_id;

insert into public.people (company_id, user_id, first_name, last_name, function_label, hired_on, active)
select company.id, fixture.user_id, fixture.first_name, fixture.last_name, fixture.function_label, current_date - 365, true
from (values
  ('75000000-0000-0000-0000-000000000101'::uuid, 'Diane', 'DIRECTION', 'Direction'),
  ('75000000-0000-0000-0000-000000000102'::uuid, 'Marc', 'MARIN', 'Matelot')
) fixture(user_id, first_name, last_name, function_label)
cross join public.companies company
where company.code = 'bbtm';

insert into public.qhse_service_notes (
  company_id, chronology_code, subject, body, scope, status, author_person_id,
  author_identity_snapshot, author_signature_snapshot, authored_on, published_at,
  published_by, created_by
)
select
  company.id, 'NS CORRECTION TEST', 'Objet incomplet', 'Contenu incomplet',
  'all_accounts', 'published', editor.id,
  jsonb_build_object('display_name', 'Émetteur incomplet', 'person_id', editor.id),
  jsonb_build_object('signature_id', 123),
  current_date - 10, current_timestamp - interval '10 days', editor.user_id, editor.user_id
from public.companies company
join public.people editor
  on editor.company_id = company.id
 and editor.user_id = '75000000-0000-0000-0000-000000000101'
where company.code = 'bbtm';

select set_config(
  'test.service_note_correction.id',
  (select id::text from public.qhse_service_notes where chronology_code = 'NS CORRECTION TEST'),
  false
);
select set_config(
  'test.service_note_correction.published_at',
  (select published_at::text from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint),
  false
);

insert into public.qhse_service_notes (
  company_id, chronology_code, subject, body, scope, status, author_person_id,
  author_identity_snapshot, author_signature_snapshot, authored_on, published_at,
  published_by, created_by, last_recalled_at, last_recalled_by, last_recalled_chronology_code
)
select company_id, '', 'Ancien objet rappelé', body, scope, 'recalled', author_person_id,
  author_identity_snapshot, author_signature_snapshot, authored_on, published_at,
  published_by, created_by, current_timestamp - interval '1 day', published_by, 'NS RECALLED CORRECTION TEST'
from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint;

select set_config('test.service_note_correction.recalled_id', id::text, true),
  set_config('test.service_note_correction.recalled_updated_at', updated_at::text, true),
  set_config('test.service_note_correction.recalled_unchanged', (
    (to_jsonb(note) - array['subject', 'body', 'authored_on', 'updated_at', 'author_identity_snapshot'])
    || jsonb_build_object('author_identity_snapshot', author_identity_snapshot - 'display_name')
  )::text, true)
from public.qhse_service_notes note where last_recalled_chronology_code = 'NS RECALLED CORRECTION TEST';

insert into public.qhse_service_note_recipients (
  company_id, note_id, user_id, person_id,
  first_name_snapshot, last_name_snapshot, function_snapshot
)
select note.company_id, note.id, person.user_id, person.id,
       person.first_name, person.last_name, person.function_label
from public.qhse_service_notes note
join public.people person
  on person.company_id = note.company_id
 and person.user_id = '75000000-0000-0000-0000-000000000102'
where note.id in (current_setting('test.service_note_correction.id')::bigint, current_setting('test.service_note_correction.recalled_id')::bigint);

insert into public.qhse_service_note_signatures (
  company_id, note_id, recipient_id, user_id, person_id, identity_snapshot,
  signature_version_id, signature_snapshot, signed_at, read_confirmed, signature_kind
)
select recipient.company_id, recipient.note_id, recipient.id, recipient.user_id, recipient.person_id,
       jsonb_build_object('display_name', 'Marc MARIN'), null, null, null, true, 'historical_assumed'
from public.qhse_service_note_recipients recipient
where recipient.note_id in (current_setting('test.service_note_correction.id')::bigint, current_setting('test.service_note_correction.recalled_id')::bigint);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000101', true);

update public.qhse_service_notes
set subject = 'Tentative directe'
where id = current_setting('test.service_note_correction.id')::bigint;
select is(
  (select subject from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint),
  'Objet incomplet',
  'direct table updates still cannot bypass the protected workflow'
);

select lives_ok(
  format(
    'select public.update_service_note_information(%s, %L, %L, %L::date, %L)',
    current_setting('test.service_note_correction.id')::bigint,
    'Objet complété',
    '<p>Contenu complété sans rediffusion.</p>',
    current_date - 5,
    'Élodie ÉMETTRICE'
  ),
  'Direction can correct information on an already-published note'
);
select is((select subject from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'Objet complété', 'the subject is updated');
select is((select body from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), '<p>Contenu complété sans rediffusion.</p>', 'the body is updated');
select is((select authored_on from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), current_date - 5, 'the document date is updated');
select is((select author_identity_snapshot->>'display_name' from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'Élodie ÉMETTRICE', 'the displayed issuer is updated');
select is((select status from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'published', 'the published status is unchanged');
select is((select chronology_code from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'NS CORRECTION TEST', 'the chronology is unchanged');
select is((select published_at from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), current_setting('test.service_note_correction.published_at')::timestamptz, 'the publication timestamp is unchanged');
select is((select published_by from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), '75000000-0000-0000-0000-000000000101'::uuid, 'the publication actor is unchanged');
select is((select scope from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'all_accounts', 'the audience scope is unchanged');
select is((select count(*)::integer from public.qhse_service_note_recipients where note_id = current_setting('test.service_note_correction.id')::bigint), 1, 'the recipient register is unchanged');
select is((select count(*)::integer from public.qhse_service_note_signatures where note_id = current_setting('test.service_note_correction.id')::bigint), 1, 'the signature register is unchanged');
select is((select author_identity_snapshot->>'person_id' from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), (select author_person_id::text from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'the issuer account identity remains unchanged');

select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000102', true);
select throws_ok(
  format(
    'select public.update_service_note_information(%s, %L, %L, current_date, %L)',
    current_setting('test.service_note_correction.id')::bigint,
    'Altération Marin',
    '<p>Altération</p>',
    'Marc MARIN'
  ),
  '42501',
  'SERVICE_NOTE_INFORMATION_UPDATE_FORBIDDEN.',
  'a Marin cannot correct a service note'
);
select is((select subject from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint), 'Objet complété', 'the forbidden attempt changes nothing');

select ok(has_function_privilege(
  'authenticated', 'public.update_recalled_service_note_information(bigint,text,text,date,text,timestamptz)', 'EXECUTE'
), 'the recalled-note correction RPC is available to authenticated clients');
select ok(not has_function_privilege(
  'anon', 'public.update_recalled_service_note_information(bigint,text,text,date,text,timestamptz)', 'EXECUTE'
), 'anonymous clients cannot invoke the recalled-note correction RPC');
select throws_ok($$
  select public.update_recalled_service_note_information(
    current_setting('test.service_note_correction.recalled_id')::bigint, 'Altération Marin', 'Altération',
    current_date, 'Marc MARIN', current_setting('test.service_note_correction.recalled_updated_at')::timestamptz
  )
$$, '42501', 'SERVICE_NOTE_INFORMATION_UPDATE_FORBIDDEN.', 'Marin cannot update a recalled note');

select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000104', true);
select throws_ok($$
  select public.update_recalled_service_note_information(
    current_setting('test.service_note_correction.recalled_id')::bigint, 'Autre société', 'Altération',
    current_date, 'Autre admin', current_setting('test.service_note_correction.recalled_updated_at')::timestamptz
  )
$$, '42501', 'SERVICE_NOTE_INFORMATION_UPDATE_FORBIDDEN.', 'Admin from another company cannot update the note');

select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000101', true);
select throws_ok($$
  select public.update_recalled_service_note_information(
    id, 'Note rediffusée', 'Altération', current_date, 'Diane Direction', updated_at
  )
  from public.qhse_service_notes where id = current_setting('test.service_note_correction.id')::bigint
$$, '23514', 'SERVICE_NOTE_UPDATE_RECALLED_ONLY.', 'the recalled-note editor cannot update a published note');
select throws_ok($$
  select public.update_recalled_service_note_information(
    current_setting('test.service_note_correction.recalled_id')::bigint, ' ', 'Nouveau contenu',
    current_date, 'Diane Direction', current_setting('test.service_note_correction.recalled_updated_at')::timestamptz
  )
$$, '23514', 'SERVICE_NOTE_SUBJECT_INVALID.', 'the recalled-note editor uses the existing validation');
select is(
  public.update_recalled_service_note_information(
    current_setting('test.service_note_correction.recalled_id')::bigint, ' Objet corrigé ', '<p>Contenu corrigé</p>',
    current_date - 2, ' Émetteur corrigé ', current_setting('test.service_note_correction.recalled_updated_at')::timestamptz
  ),
  current_setting('test.service_note_correction.recalled_id')::bigint,
  'Direction can update the recalled note'
);
select is(
  (
    select jsonb_build_array(subject, body, authored_on, author_identity_snapshot->>'display_name')
    from public.qhse_service_notes where id = current_setting('test.service_note_correction.recalled_id')::bigint
  ),
  jsonb_build_array('Objet corrigé', '<p>Contenu corrigé</p>', current_date - 2, 'Émetteur corrigé'),
  'only the permitted document fields are updated'
);
select is(
  (
    select (to_jsonb(note) - array['subject', 'body', 'authored_on', 'updated_at', 'author_identity_snapshot'])
      || jsonb_build_object('author_identity_snapshot', author_identity_snapshot - 'display_name')
    from public.qhse_service_notes note where id = current_setting('test.service_note_correction.recalled_id')::bigint
  ),
  current_setting('test.service_note_correction.recalled_unchanged')::jsonb,
  'the publication, recall audit, chronology, signature and identity attributes remain unchanged'
);
select is(
  (select count(*) from public.qhse_service_note_signatures signature
    join public.qhse_service_note_recipients recipient on recipient.id = signature.recipient_id
    where signature.note_id = current_setting('test.service_note_correction.recalled_id')::bigint
      and signature.signature_kind = 'historical_assumed' and signature.read_confirmed),
  1::bigint,
  'the existing recipient and signature remain attached'
);
select isnt(
  (select updated_at from public.qhse_service_notes where id = current_setting('test.service_note_correction.recalled_id')::bigint),
  current_setting('test.service_note_correction.recalled_updated_at')::timestamptz,
  'a correction advances the optimistic concurrency token'
);
select throws_ok($$
  select public.update_recalled_service_note_information(
    current_setting('test.service_note_correction.recalled_id')::bigint, 'Autre correction', 'Nouveau contenu',
    current_date, 'Diane Direction', current_setting('test.service_note_correction.recalled_updated_at')::timestamptz
  )
$$, 'PT409', 'SERVICE_NOTE_UPDATE_STALE.', 'a stale editor cannot overwrite the latest correction');
select throws_ok($$
  select public.update_recalled_service_note_information(
    current_setting('test.service_note_correction.recalled_id')::bigint, 'Autre correction', 'Nouveau contenu',
    current_date, 'Diane Direction', null
  )
$$, 'PT409', 'SERVICE_NOTE_UPDATE_STALE.', 'omitting the timestamp cannot bypass the stale edit guard');

select set_config('request.jwt.claim.sub', '75000000-0000-0000-0000-000000000103', true);
select lives_ok($$
  select public.update_recalled_service_note_information(
    id, 'Correction Admin', 'Nouveau contenu Admin', current_date, 'Ari Admin', updated_at
  )
  from public.qhse_service_notes where id = current_setting('test.service_note_correction.recalled_id')::bigint
$$, 'an administrator of the current company can update a recalled note');
select is(
  (select jsonb_build_array(subject, status) from public.qhse_service_notes
    where id = current_setting('test.service_note_correction.recalled_id')::bigint),
  jsonb_build_array('Correction Admin', 'recalled'),
  'the administrator correction is recorded without rediffusion'
);

select * from finish();
rollback;
