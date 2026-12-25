begin;
select no_plan();
select has_trigger('public', 'sea_operations', 'sea_operations_reviewed_signature', 'the real signing transition checks reviewed data');

-- Isolate the same trigger from user assignment and storage fixtures. The existing
-- sea_operations_test exercises the RPC, authorizations and optimistic locking.
create temporary table reviewed_fixture (status text, draft jsonb);
create trigger sea_operations_reviewed_signature after update of status on reviewed_fixture
  for each row when (old.status = 'draft' and new.status = 'signed')
  execute function sea_operation_private.guard_reviewed_signature();

create function pg_temp.exercise_review(etas text[], departure text default '2026-10-16T08:00',
  arrival text default '2026-10-16T17:00', latitude text default '49°30 N',
  longitude text default '001°25 O', decision text default 'GO', changed boolean default false)
returns void language plpgsql as $$
begin
  insert into reviewed_fixture values ('draft', jsonb_build_object('decision', decision,
    'vessel', jsonb_build_object('etd', departure, 'eta', arrival),
    'waypoints', (select jsonb_agg(jsonb_build_object('latitude', latitude, 'longitude', longitude,
      'eta', eta, 'ukc', '2 m') order by ordinal) from unnest(etas) with ordinality as points(eta, ordinal))));
  update reviewed_fixture set status = 'signed',
    draft = case when changed then jsonb_set(draft, '{waypoints,0,ukc}', '"3 m"') else draft end
    where status = 'draft';
end;
$$;

select lives_ok($$select pg_temp.exercise_review(array['08:00','13:00','13:00','17:00'])$$, 'same-day and equal minutes are valid');
select lives_ok($$select pg_temp.exercise_review(array['23:59','00:01'], '2026-10-16T23:00','2026-10-17T01:00')$$, 'midnight on an unambiguous voyage');
select lives_ok($$select pg_temp.exercise_review(array['2026-10-25T02:50+02:00','2026-10-25T02:10+01:00'], '2026-10-25T00:00Z','2026-10-25T03:00')$$, 'explicit offsets disambiguate the Paris clock change');
select throws_ok($$select pg_temp.exercise_review(array['08:00','13:00','12:00','17:00'])$$, '22023', null, 'a backward intermediate hour cannot silently roll into tomorrow');
select throws_ok($$select pg_temp.exercise_review(array['2026-10-16T13:00','2026-10-16T10:00Z'])$$, '22023', null, 'compare local time to UTC');
select throws_ok($$select pg_temp.exercise_review(array['09:00'], arrival => '2026-10-17T17:00')$$, '22023', null, 'multi-day ambiguity requires a date');
select throws_ok($$select pg_temp.exercise_review(array['2026-10-25T02:30'], '2026-10-25T01:00','2026-10-25T03:00')$$, '22023', null, 'repeated Paris hour');
select throws_ok($$select pg_temp.exercise_review(array['2026-03-29T02:30'], '2026-03-29T01:00','2026-03-29T03:00')$$, '22023', null, 'missing Paris hour');
select throws_ok($$select pg_temp.exercise_review(array['09:00'], latitude => '95°N')$$, '22023', null, 'invalid latitude');
select throws_ok($$select pg_temp.exercise_review(array['09:00'], longitude => '180°01 E')$$, '22023', null, 'invalid longitude');
select throws_ok($$select pg_temp.exercise_review(array['09:00'], changed => true)$$, '40001', null, 'a changed UKC requires a new review');
select lives_ok($$select pg_temp.exercise_review(array['12:00','11:00'], latitude => '95°N', decision => 'NO_GO')$$, 'an unfinished route never precludes a NO GO');
select * from finish();
rollback;
