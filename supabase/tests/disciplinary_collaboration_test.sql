-- Isolated authenticated accounts and notifications; everything is rolled back.
begin;
do $$
declare
 company bigint; person bigint; target_case_id uuid:=gen_random_uuid();
 emitter uuid:=gen_random_uuid(); administrator uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); actor uuid;
 c jsonb; stale_version timestamptz; proposal uuid; role_name text;
 assigned_case_id uuid:=gen_random_uuid(); reason_key text; retired_action text;
 form jsonb:='{"employeeName":"Fixture COLLABORATION","address":"Adresse de test","fault":"simple","sanction":"avertissement","reason":"vol","maritime":true,"captainMandate":false,"summonsDelivery":"registered","interviewOutcome":"held","municipalityAddress":"Mairie de test","dismissalSummonsConfirmed":true,"facts":"Faits datés","evidence":"Témoin","rules":"Consigne","factsOn":"2026-09-15","knownOn":"2026-09-15"}';
 letter jsonb; summons jsonb; invalid_drafts jsonb;
 pair_id uuid:=gen_random_uuid(); pair jsonb;
 saved_event uuid; first_step uuid; follow_up jsonb; invalid_follow_up jsonb; event_count bigint;
 evidence_id uuid; other_file_id uuid; filed_letter_id uuid;
begin
 select id into strict company from public.companies where code='bbtm';
 foreach actor in array array[emitter,administrator,outsider] loop
   role_name:=case when actor=emitter then 'direction' when actor=administrator then 'admin' else 'marin' end;
   insert into auth.users(id,email) values(actor,actor::text || '@example.invalid');
   insert into public.profiles(id,email,display_name,active_company_id) values(actor,actor::text || '@example.invalid','Fixture ' || role_name,company);
   insert into public.company_memberships(company_id,user_id,active) values(company,actor,true) on conflict(company_id,user_id) do update set active=true;
   insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
 end loop;
 insert into public.people(company_id,first_name,last_name,function_label,hired_on,active)
 values(company,'Fixture','COLLABORATION','Matelot',current_date-365,true) returning id into person;
 perform set_config('request.jwt.claim.sub',emitter::text,true);
 execute 'set local role authenticated';
 -- Record the first step before a letter exists. A bad follow-up also cancels creation.
 begin
   perform public.disciplinary_mutate('create',target_case_id,null,jsonb_build_object(
     'company_id',company,'person_id',person,'data',form,'follow_up','{"step":"note","date":"2026-09-15","note":""}'::jsonb));
   raise exception 'Created a case with an empty note';
 exception when check_violation then null; end;
 follow_up:='{"step":"facts","date":"2026-09-15","note":"Premier constat"}'::jsonb;
 c:=public.disciplinary_mutate('create',target_case_id,null,jsonb_build_object(
   'company_id',company,'person_id',person,'data',form,'follow_up',follow_up));
 select id into strict first_step from public.disciplinary_events
 where case_id=target_case_id and kind='procedure' and detail=follow_up and actor_id=emitter;
 assert c->>'issuer_id'=emitter::text and c->>'workflow_status'='draft', 'Default issuer/draft incorrect';
 assert c->'letter_drafts'='{}'::jsonb, 'Unexpected drafts on a new case';
 assert c->'data'=form, 'New preparation fields not preserved during creation';
 assert exists(select 1 from jsonb_array_elements(public.disciplinary_reviewers(company)) x where x->>'id'=administrator::text), 'Issuer directory lost admin';
 assert not exists(select 1 from jsonb_array_elements(public.disciplinary_reviewers(company)) x where x->>'id'=outsider::text), 'Forbidden issuer in directory';
 foreach reason_key in array array[
   'stupefiants_averes','alcool_avere','impregnation_presumee','ivresse_manifeste','comportement_evocateur',
   'vol','harcelement_moral','harcelement_sexuel','violences','voies_de_fait','desobeissance','absence_irreguliere',
   'securite','degradation','trafic','introduction_alcool','introduction_stupefiants','non_respect_consigne','ordre_public','autre'
 ] loop
   c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
     jsonb_build_object('data',form || jsonb_build_object('reason',reason_key),'letter',null));
   assert c->'data'->>'reason'=reason_key and c->'data'->>'summonsDelivery'='registered', 'Saved reason or extra field lost';
 end loop;
 begin
   perform public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form || '{"reason":"invalide"}'));
   raise exception 'Unrecognized reason accepted';
 exception when check_violation then null; end;
 letter:=jsonb_build_object('kind','notification','date','2026-09-15','subject','Objet initial','body','<p>Texte initial</p>',
   'employeeName','Fixture COLLABORATION','address','Adresse de test','emitterName','Faux nom','emitterFunction','Direction','signatureDataUrl','data:image/png;base64,AA==','reviewedForm',form::text);
 summons:=letter || '{"kind":"convocation","subject":"Convocation personnalisée","body":"<p>Entretien individuel</p>"}';

 -- Drafts can be prepared together. Each validation archives only the active letter.
 pair:=public.disciplinary_mutate('create',pair_id,null,jsonb_build_object(
   'company_id',company,'person_id',person,'data',form,'letter',summons,'letter_drafts',jsonb_build_object('notification',letter)));
 assert pair#>>'{letter_drafts,notification,emitterName}'='Fixture direction', 'Other draft issuer was spoofed on creation';
 begin
   perform public.disciplinary_mutate('procedure',pair_id,null,
     jsonb_build_object('step','note','date','2026-09-16','note','Autre dossier','step_id',first_step));
   raise exception 'Note linked across cases';
 exception when check_violation then null; end;
 pair:=public.disciplinary_mutate('validate',pair_id,(pair->>'updated_at')::timestamptz);
 assert exists(select 1 from public.disciplinary_validated_letters l where l.case_id=pair_id and l.data=form and l.letter=pair->'letter'
   and l.letter->>'kind'='convocation'), 'Summons snapshot contains unrelated data';
 pair:=public.disciplinary_start_letter(pair_id,(pair->>'updated_at')::timestamptz);
 assert pair->'letter'='null'::jsonb and pair#>>'{letter_drafts,notification,body}'=letter->>'body', 'Next letter lost the notification';
 pair:=public.disciplinary_mutate('save',pair_id,(pair->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',pair#>'{letter_drafts,notification}','letter_drafts','{}'::jsonb));
 pair:=public.disciplinary_mutate('validate',pair_id,(pair->>'updated_at')::timestamptz);
 assert pair->'letter_drafts'='{}'::jsonb and
   (select count(*)=2 and count(distinct l.letter->>'kind')=2 from public.disciplinary_validated_letters l where l.case_id=pair_id),
   'The two final letters were not kept separately';

 -- A draft and the optional note about a previous save are written atomically.
 insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind)
 values(target_case_id,'preuve.pdf','fixture/preuve.pdf',current_date,'attachment') returning id into evidence_id;
 insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind)
 values(pair_id,'preuve.pdf','fixture/autre/preuve.pdf',current_date,'attachment') returning id into other_file_id;
 begin
   perform public.disciplinary_mutate('procedure',target_case_id,null,
     jsonb_build_object('step','facts','date','2026-09-15','document_id',other_file_id));
   raise exception 'Step accepted a document of another case of the same employee';
 exception when check_violation then null; end;
 select e.id into strict saved_event from public.disciplinary_events e
 where e.case_id=target_case_id and e.kind='save' order by e.created_at desc limit 1;
 follow_up:=jsonb_build_object('step','note','date','2026-09-15','note','Note du brouillon','draft_id',saved_event,'document_id',evidence_id);
 select count(*) into event_count from public.disciplinary_events where case_id=target_case_id;
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',null,'follow_up',follow_up));
 assert (select count(*)=event_count+2 from public.disciplinary_events where case_id=target_case_id), 'Missing or duplicate save/follow-up';
 assert (select count(*)=1 from public.disciplinary_events e where e.case_id=target_case_id
   and e.kind='procedure' and e.actor_id=emitter and e.detail=follow_up), 'Linked note lost or changed';
 assert exists(select 1 from public.disciplinary_events e where e.id=saved_event and e.detail='{}'::jsonb), 'Previous event altered';
 foreach invalid_follow_up in array array[
   'null'::jsonb, '[]'::jsonb, follow_up - 'note', follow_up || '{"note":123}', follow_up - 'document_id' || jsonb_build_object('note',E' \n\t'),
   follow_up || jsonb_build_object('note',repeat('x',5001)), follow_up || '{"step":"facts"}',
   follow_up || '{"draft_id":"invalid"}', follow_up || '{"draft_id":null}',
   follow_up || '{"document_id":"invalid"}', follow_up || '{"document_id":null}',
   follow_up || jsonb_build_object('document_id',gen_random_uuid()),
   follow_up || jsonb_build_object('document_id',other_file_id),
   follow_up - 'draft_id' || jsonb_build_object('note','','document_id',other_file_id),
   follow_up - 'draft_id' || '{"related_step":null}',
   follow_up - 'draft_id' || '{"related_step":"note"}',
   follow_up - 'draft_id' || '{"related_step":"unknown"}',
   follow_up - 'draft_id' || '{"step":"facts","related_step":"facts"}',
   follow_up - 'draft_id' - 'document_id' || '{"related_step":"facts"}',
   follow_up || '{"related_step":"facts"}',
   follow_up - 'draft_id' || jsonb_build_object('step_id',first_step,'related_step','facts'),
   follow_up || jsonb_build_object('draft_id',(select id from public.disciplinary_events where case_id=pair_id and kind='create')),
   follow_up || jsonb_build_object('draft_id',first_step),
   follow_up || jsonb_build_object('step_id',first_step),
   follow_up - 'draft_id' || '{"step_id":null}',
   follow_up - 'draft_id' || '{"step_id":"invalid"}',
   follow_up - 'draft_id' || jsonb_build_object('step_id',saved_event),
   follow_up - 'draft_id' || jsonb_build_object('step','facts','step_id',first_step),
   follow_up - 'draft_id' || jsonb_build_object('step_id',(select id from public.disciplinary_events
     where case_id=target_case_id and kind='procedure' and detail->>'step'='note'))
 ] loop
   begin
     perform public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
       jsonb_build_object('data',form || '{"facts":"Must roll back"}','follow_up',invalid_follow_up));
     raise exception 'Invalid follow-up accepted';
   exception when check_violation then null; end;
 end loop;
 assert (select count(*)=event_count+2 from public.disciplinary_events where case_id=target_case_id), 'Failed follow-up left a save event';
 assert (select data=form and updated_at=(c->>'updated_at')::timestamptz from public.disciplinary_cases where id=target_case_id),
   'Failed follow-up changed the draft';
 -- A document-only entry belongs to a tab, without completing the step or linking to the implicit save.
 follow_up:=jsonb_build_object('step','note','date','2026-09-16','note','','document_id',evidence_id,'related_step','summons_sent');
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',null,'follow_up',follow_up));
 assert exists(select 1 from public.disciplinary_events where case_id=target_case_id and kind='procedure'
   and actor_id=emitter and detail=follow_up), 'Document-only entry lost its tab or was reattached to a draft';
 assert (select count(*)=1 from public.disciplinary_events where case_id=target_case_id and kind='procedure'
   and detail->>'step'<>'note'), 'Attaching a document advanced the case';
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',c->'letter','follow_up','{"step":"note","date":"2026-09-16","note":"Avec le brouillon"}'::jsonb));
 assert exists(select 1 from public.disciplinary_events n join public.disciplinary_events d on d.id::text=n.detail->>'draft_id'
   where n.case_id=target_case_id and n.kind='procedure' and n.detail->>'note'='Avec le brouillon'
     and d.case_id=n.case_id and d.kind='save' and d.id<>saved_event), 'Note not linked to its own save';
 follow_up:=jsonb_build_object('step','note','date','2026-09-16','note','Complément au constat','step_id',first_step);
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',null,'follow_up',follow_up));
 assert exists(select 1 from public.disciplinary_events where case_id=target_case_id and kind='procedure'
   and actor_id=emitter and detail=follow_up), 'Saving the preparation reattached the step note to a draft';

 begin
   perform public.disciplinary_mutate('create',assigned_case_id,null,jsonb_build_object('company_id',company,'person_id',person,
     'data',form,'issuer_id',administrator,'letter_drafts',jsonb_build_object('convocation',summons)));
   raise exception 'Created another issuer’s inactive draft';
 exception when insufficient_privilege then null; end;
 foreach invalid_drafts in array array[
   '[]'::jsonb, 'null'::jsonb, '{"unknown":{"kind":"unknown"}}'::jsonb, '{"convocation":null}'::jsonb,
   jsonb_build_object('notification',letter), jsonb_build_object('convocation',letter),
   jsonb_build_object('convocation',summons || jsonb_build_object('body',repeat('x',2000000)))
 ] loop
   begin
     perform public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
       jsonb_build_object('data',form,'letter',letter,'letter_drafts',invalid_drafts));
     raise exception 'Invalid, duplicate or oversized inactive letter accepted';
   exception when check_violation then null; end;
 end loop;
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',letter,'letter_drafts',jsonb_build_object('convocation',summons)));
 assert c->'letter'->>'emitterName'='Fixture direction', 'Issuer identity was spoofed';
 assert c#>>'{letter_drafts,convocation,emitterName}'='Fixture direction', 'Other draft issuer was spoofed on save';
 -- Filing either saved letter keeps the preparation and both letters editable.
 insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot) values
   (target_case_id,'notice.docx','fixture/notice.docx',current_date,'letter',c->'letter'),
   (target_case_id,'summons.docx','fixture/summons.docx',current_date,'letter',c#>'{letter_drafts,convocation}');
 assert not exists(select 1 from public.disciplinary_validated_letters where case_id=target_case_id), 'Filing validated a letter';
 assert (select workflow_status='draft' and updated_at=(c->>'updated_at')::timestamptz from public.disciplinary_cases
   where id=target_case_id), 'Filing changed the case';
 begin
   insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot)
   values(target_case_id,'changed.docx','fixture/changed.docx',current_date,'letter',c->'letter' || '{"subject":"Unsaved"}');
   raise exception 'Unsaved changes filed';
 exception when check_violation then null; end;
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',c#>'{letter_drafts,convocation}','letter_drafts',jsonb_build_object('notification',c->'letter')));
 assert c#>>'{letter,subject}'=summons->>'subject' and c#>>'{letter_drafts,notification,body}'=letter->>'body', 'Draft switch lost edits';
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,
   jsonb_build_object('data',form,'letter',c#>'{letter_drafts,notification}','letter_drafts',jsonb_build_object('convocation',c->'letter')));
 stale_version:=(c->>'updated_at')::timestamptz;
 c:=public.disciplinary_mutate('save',target_case_id,stale_version,jsonb_build_object('data',form,'letter',(c->'letter') || '{"subject":"Nouvel objet émetteur"}'));
 assert (select letter_snapshot->>'subject'='Objet initial' from public.disciplinary_documents
   where case_id=target_case_id and file_name='notice.docx'), 'Editing the letter modified the filed copy';
 assert c#>>'{letter_drafts,convocation,subject}'=summons->>'subject', 'Old client erased another draft';
 begin
   perform public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form,'letter',summons));
   raise exception 'Old client overwrote an existing hidden draft';
 exception when check_violation then null; end;
 begin perform public.disciplinary_mutate('save',target_case_id,stale_version,jsonb_build_object('data',form,'letter',letter)); raise exception 'Stale write applied'; exception when serialization_failure then null; end;
 begin perform public.disciplinary_mutate('issuer',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('issuer_id',outsider)); raise exception 'Marin became issuer'; exception when insufficient_privilege then null; end;
 perform public.disciplinary_mutate('create',assigned_case_id,null,
   jsonb_build_object('company_id',company,'person_id',person,'issuer_id',administrator,'data',form,'letter',null));
 assert not exists(select 1 from public.disciplinary_notifications n where n.case_id=assigned_case_id), 'Another recipient’s notification leaked';
 execute 'reset role';

 -- A non-issuer can still read and log follow-up. Neither a draft nor a proposal may be written.
 perform set_config('request.jwt.claim.sub',administrator::text,true);
 execute 'set local role authenticated';
 assert (select count(*)=1 from public.disciplinary_bell_notifications() n where n.case_id=assigned_case_id), 'Missing initial assignment';
 follow_up:=jsonb_build_object('step','note','date','2026-09-16','note','Suivi administratif',
   'draft_id',(select id from public.disciplinary_events where case_id=target_case_id and kind='create'));
 perform public.disciplinary_mutate('procedure',target_case_id,null,follow_up);
 assert exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id and e.kind='procedure'
   and e.actor_id=administrator and e.detail=follow_up), 'Admin note on original draft lost';
 follow_up:=jsonb_build_object('step','note','date','2026-09-17','note','Complément administratif','step_id',first_step);
 perform public.disciplinary_mutate('procedure',target_case_id,null,follow_up);
 assert exists(select 1 from public.disciplinary_events where case_id=target_case_id and kind='procedure'
   and actor_id=administrator and detail=follow_up), 'Admin note on original step lost';
 assert (select detail->>'note'='Premier constat' and actor_id=emitter from public.disciplinary_events
   where id=first_step), 'Linked notes modified the original step';
 begin
   insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot)
   values(target_case_id,'admin.docx','fixture/admin.docx',current_date,'letter',c->'letter');
   raise exception 'Non-issuer filed a saved letter';
 exception when check_violation then null; end;
 begin update public.disciplinary_cases set letter='{}' where id=target_case_id; raise exception 'Direct write bypassed RPC'; exception when insufficient_privilege then null; end;
 begin update public.disciplinary_notifications n set title='tampered' where n.case_id=assigned_case_id; raise exception 'Notification mutable'; exception when insufficient_privilege then null; end;
 begin
   perform public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form,'letter',letter,'letter_drafts','{}'::jsonb));
   raise exception 'Non-issuer wrote another issuer’s draft';
 exception when insufficient_privilege then null; end;
 begin perform public.disciplinary_mutate('validate',target_case_id,(c->>'updated_at')::timestamptz); raise exception 'Non-issuer validated'; exception when insufficient_privilege then null; end;
 assert not exists(select 1 from public.disciplinary_reviews r where r.case_id=target_case_id), 'Non-issuer created a proposal';
 execute 'reset role';

 -- Reassignment invalidates the former signature. Seed legacy history as the fixture owner.
 perform set_config('request.jwt.claim.sub',emitter::text,true);
 execute 'set local role authenticated';
 c:=public.disciplinary_mutate('issuer',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('issuer_id',administrator));
 assert c->'letter'->>'signatureDataUrl'='' and c->'letter'->>'emitterName'='Fixture admin', 'Transfer retained former identity/signature';
 assert c#>>'{letter_drafts,convocation,emitterName}'='Fixture admin' and c#>>'{letter_drafts,convocation,signatureDataUrl}'=''
   and c#>>'{letter_drafts,convocation,emitterFunction}'=c#>>'{letter,emitterFunction}'
   and c#>>'{letter_drafts,convocation,body}'=summons->>'body', 'Transfer lost other draft or kept old signature';
 execute 'reset role';
 insert into public.disciplinary_participants(case_id,user_id,invited_by) values(target_case_id,emitter,administrator);
 insert into public.disciplinary_reviews(case_id,author_id,author_name,kind,target,field,before_value,after_value)
 values(target_case_id,emitter,'Fixture direction','change','letter','subject',c->'letter'->'subject','"Ancienne proposition"') returning id into proposal;
 insert into public.disciplinary_notifications(case_id,recipient_id,title) values
 (target_case_id,administrator,'Courrier disciplinaire partagé pour relecture'),
 (target_case_id,administrator,'Nouveau commentaire sur un courrier disciplinaire'),
 (target_case_id,emitter,'Un dossier disciplinaire vous a été attribué');
 execute 'set local role authenticated';
 assert not exists(select 1 from public.disciplinary_bell_notifications() n where n.case_id=target_case_id), 'Obsolete assignment remains visible to former issuer';
 begin perform public.disciplinary_mutate('issuer',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('issuer_id',emitter)); raise exception 'Direction reclaimed draft without permission'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',administrator::text,true);
 execute 'set local role authenticated';
 assert (select count(*)=1 and bool_and(n.title='Vous êtes désormais l’émetteur du courrier disciplinaire') from public.disciplinary_bell_notifications() n where n.case_id=target_case_id), 'Incorrect assignment or old review visible';
 update public.disciplinary_notifications n set read_at=clock_timestamp() where n.id in (select b.id from public.disciplinary_bell_notifications() b where b.case_id=target_case_id);
 assert not exists(select 1 from public.disciplinary_bell_notifications() n where n.case_id=target_case_id), 'Read notification remains visible';
 foreach retired_action in array array['share','comment','resolve'] loop
   begin
     perform public.disciplinary_mutate(retired_action,target_case_id,(c->>'updated_at')::timestamptz,
       jsonb_build_object('recipients',jsonb_build_array(emitter),'comment','Test','review_id',proposal,'decision','accepted'));
     raise exception 'Retired action still allowed: %',retired_action;
   exception when insufficient_privilege then null; end;
 end loop;
 begin perform public.disciplinary_mutate('validate',target_case_id,(c->>'updated_at')::timestamptz); raise exception 'Unsigned validation allowed'; exception when check_violation then null; end;
 begin
   insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot)
   values(target_case_id,'unsigned.docx','fixture/unsigned.docx',current_date,'letter',c#>'{letter_drafts,convocation}');
   raise exception 'Unsigned letter filed';
 exception when check_violation then null; end;
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form || '{"facts":"Faits modifiés"}','letter',(c->'letter') || '{"emitterFunction":"Administration","signatureDataUrl":"data:image/png;base64,AA=="}'));
 begin perform public.disciplinary_mutate('validate',target_case_id,(c->>'updated_at')::timestamptz); raise exception 'Outdated letter allowed'; exception when check_violation then null; end;
 begin
   insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot)
   values(target_case_id,'outdated.docx','fixture/outdated.docx',current_date,'letter',c->'letter');
   raise exception 'Outdated letter filed';
 exception when check_violation then null; end;
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form,'letter',c->'letter'));
 execute 'reset role';
 update public.disciplinary_cases set workflow_status='in_review' where id=target_case_id;
 select to_jsonb(d) into c from public.disciplinary_cases d where d.id=target_case_id;
 execute 'set local role authenticated';
 begin insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot) values(target_case_id,'draft.docx','fixture/draft.docx',current_date,'letter',c->'letter'); raise exception 'Unvalidated final archive allowed'; exception when check_violation then null; end;
 c:=public.disciplinary_mutate('validate',target_case_id,(c->>'updated_at')::timestamptz);
 assert (select count(*)=1 from public.disciplinary_reviews r where r.case_id=target_case_id and r.id=proposal and r.status='pending'), 'Legacy proposal was erased or resolved';
 assert exists(select 1 from public.disciplinary_participants p where p.case_id=target_case_id and p.user_id=emitter), 'Participant history erased';
 assert c->'letter'->>'subject'='Nouvel objet émetteur', 'Validation applied an old proposal';
 execute 'reset role';
 assert not exists(select 1 from public.disciplinary_notifications n where n.case_id=target_case_id and n.title='Courrier disciplinaire validé'), 'Legacy participant notified';
 assert not exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id and e.kind in ('comment','share','resolve','proposed')), 'Retired action recorded as event';
 execute 'set local role authenticated';
 assert c->>'workflow_status'='validated' and c->>'validated_by'=administrator::text, 'Validation not recorded';
 begin perform public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form,'letter',letter)); raise exception 'Validated letter editable'; exception when check_violation then null; end;
 begin perform public.disciplinary_mutate('issuer',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('issuer_id',emitter)); raise exception 'Validated issuer changed'; exception when check_violation then null; end;
 insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot)
 values(target_case_id,'final.docx','fixture/final.docx',current_date,'letter',c->'letter') returning id into filed_letter_id;
 insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind) values(target_case_id,'piece.pdf','fixture/piece.pdf',current_date,'attachment');
 begin insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot) values(target_case_id,'altered.docx','fixture/altered.docx',current_date,'letter',letter); raise exception 'Altered archive allowed'; exception when check_violation then null; end;
 follow_up:=jsonb_build_object('step','notification_sent','date','2026-09-15','note','Remise de test','document_id',filed_letter_id);
 perform public.disciplinary_mutate('procedure',target_case_id,null,follow_up);
 assert exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id and kind='procedure'
   and e.detail=follow_up), 'Postvalidation step lost its filed letter';
 follow_up:=jsonb_build_object('step','note','date','2026-09-16','note','Justificatif du constat',
   'step_id',first_step,'document_id',evidence_id);
 perform public.disciplinary_mutate('procedure',target_case_id,null,follow_up);
 assert exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id and e.kind='procedure'
   and e.actor_id=administrator and e.detail=follow_up), 'Postvalidation note lost its step or attachment';
 follow_up:=jsonb_build_object('step','note','date','2026-09-16','note','','document_id',evidence_id);
 perform public.disciplinary_mutate('procedure',target_case_id,null,follow_up);
 assert exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id and e.kind='procedure'
   and e.actor_id=administrator and e.detail=follow_up), 'Document-only note in history lost its attachment';
 perform public.disciplinary_mutate('procedure',target_case_id,null,'{"step":"note","date":"2026-09-16","note":"Note du dossier"}');
 assert exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id and e.kind='procedure'
   and e.detail='{"step":"note","date":"2026-09-16","note":"Note du dossier"}'::jsonb), 'Standalone note lost';
 assert (select count(*)=1 from public.disciplinary_validated_letters l where l.case_id=target_case_id), 'Validated history not stored';
 begin update public.disciplinary_validated_letters l set letter='{}' where l.case_id=target_case_id; raise exception 'Validated history mutable'; exception when insufficient_privilege then null; end;
 c:=public.disciplinary_start_letter(target_case_id,(c->>'updated_at')::timestamptz);
 assert c->>'workflow_status'='draft' and c->'letter'='null'::jsonb, 'Next letter not started';
 assert c#>>'{letter_drafts,convocation,subject}'=summons->>'subject', 'Other draft lost during validation';
 assert (select count(*)=1 from public.disciplinary_validated_letters l where l.case_id=target_case_id), 'Next draft erased validation history';
 insert into public.disciplinary_documents(case_id,file_name,drive_path,document_date,kind,letter_snapshot)
 select target_case_id,'previous.docx','fixture/previous.docx',current_date,'letter',l.letter from public.disciplinary_validated_letters l where l.case_id=target_case_id;
 c:=public.disciplinary_mutate('save',target_case_id,(c->>'updated_at')::timestamptz,jsonb_build_object('data',form,'letter',letter));
 assert (select l.letter->>'subject'='Nouvel objet émetteur' from public.disciplinary_validated_letters l where l.case_id=target_case_id), 'Next draft changed previous letter';
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 execute 'set local role authenticated';
 assert not exists(select 1 from public.disciplinary_reviews r where r.case_id=target_case_id), 'Reviews leaked to Marin';
 assert not exists(select 1 from public.disciplinary_events e where e.case_id=target_case_id), 'Events leaked to Marin';
 assert not exists(select 1 from public.disciplinary_notifications n where n.case_id=target_case_id), 'Notifications leaked to Marin';
 begin perform public.disciplinary_mutate('procedure',target_case_id,null,'{"step":"facts","date":"2026-09-15"}'); raise exception 'Marin recorded follow-up'; exception when insufficient_privilege then null; end;
 begin perform public.disciplinary_reviewers(company); raise exception 'Directory leaked'; exception when insufficient_privilege then null; end;
 execute 'reset role';
 update public.company_memberships set active=false where user_id=emitter and company_id=company;
 perform set_config('request.jwt.claim.sub',emitter::text,true);
 execute 'set local role authenticated';
 assert not exists(select 1 from public.disciplinary_bell_notifications() n where n.case_id=target_case_id), 'Inactive account notifications leaked';
 begin perform public.disciplinary_mutate('procedure',target_case_id,null,'{"step":"facts","date":"2026-09-15"}'); raise exception 'Inactive account wrote'; exception when insufficient_privilege then null; end;
 execute 'reset role';
end $$;
select 'PASS: steps, linked notes and case-scoped attachments, issuer-only filing, independent drafts, conflicts, transfer and validated archives' as result;
rollback;
