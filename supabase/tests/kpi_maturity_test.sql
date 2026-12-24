-- Isolated Auth subjects and synthetic data for each real role.
begin;
do $test$
<<fixture>>
declare
  company bigint;
  other_company bigint;
  actor uuid;
  role_name text;
  axis uuid;
  other_axis uuid;
  person bigint;
  vessel bigint;
  objective uuid;
  existing uuid;
  foreign_objective uuid;
  payload jsonb;
  edit jsonb;
  followup jsonb;
  attachment jsonb;
  extras jsonb;
  former_person bigint;
  foreign_person bigint;
  edited_id uuid;
  linked jsonb;
  multi jsonb;
  rev integer := 0;
  snapshot jsonb;
  invalid jsonb;
  config jsonb := '{
    "levels":[{"id":"one","label":"A","threshold":1},{"id":"two","label":"B","threshold":75.5}],
    "tasks":[
      {"id":"t1","processId":"quality","section":"Examples","category":"Test","task":"Example","pilot":"Free text","goals":["one"],"done":["two"]},
      {"id":"t2","processId":"custom:1","section":"","category":"Pending","task":"","pilot":"","goals":[],"done":[]}
    ],
    "pilots":["Test A","Test B"]
  }';
  other_year jsonb := '{"levels":[{"id":"only","label":"Test","threshold":100}],"tasks":[],"pilots":[]}';
begin
  insert into public.companies(code,name) values('matrix-a-'||gen_random_uuid(),'Test A') returning id into company;
  insert into public.companies(code,name) values('matrix-b-'||gen_random_uuid(),'Test B') returning id into other_company;
  insert into qhse_policy_private.kpi_maturity(company_id, year, config, revision) values(other_company,2026,other_year,91);
  insert into public.qhse_policy_processes(company_id,name) values(company,'Safety') returning id into axis;
  insert into public.qhse_policy_processes(company_id,name) values(other_company,'Foreign') returning id into other_axis;
  insert into public.qhse_policy_objectives(company_id,process_id,title)
    values(company,axis,'Existing') returning id into existing;
  insert into public.qhse_policy_objectives(company_id,process_id,title)
    values(other_company,other_axis,'Foreign') returning id into foreign_objective;
  insert into public.people(company_id,first_name,last_name,hired_on,active)
    values(company,'Marie','Test',current_date-10,true) returning id into person;
  insert into public.people(company_id,first_name,last_name,hired_on,departed_on)
    values(company,'Former','Personnel',current_date-15,current_date-2) returning id into former_person;
  insert into public.people(company_id,first_name,last_name,hired_on)
    values(other_company,'Foreign','Personnel',current_date-15) returning id into foreign_person;
  insert into public.vessels(company_id,name) values(company,'Test vessel') returning id into vessel;
  payload := jsonb_build_object('taskId','t1','processId',axis,'title','Short title','description','Details',
    'ownerKind','office','ownerLabel','Capitaines GOURY','ownerPersonId',null,'ownerVesselId',null,
    'dueOn','2026-12-31','initialProgress',37.5,'indicatorId','safety.tf');
  multi := jsonb_set(jsonb_set(config,'{tasks,0,task}',to_jsonb(repeat('Long task ',35))),'{tasks,1,task}','"Second"');
  update public.role_module_permissions set is_visible=(module_key='kpi') where module_key in ('qhsePolicy','kpi');

  foreach role_name in array array['admin','direction','armement','capitaine','marin'] loop
    actor := gen_random_uuid();
    insert into auth.users(id,email,raw_user_meta_data) values(actor,actor||'@example.invalid','{"role":"admin"}');
    insert into public.profiles(id,email,display_name,active_company_id) values(actor,actor||'@example.invalid','Matrix '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
      on conflict (company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated','user_metadata',jsonb_build_object('role','admin'))::text,true);
    execute 'set local role authenticated';
    snapshot := public.kpi_maturity_snapshot(2026);
    assert (snapshot->>'can_edit')::boolean=(role_name in ('admin','direction')), 'Bad edit permission';
    assert (snapshot->>'revision')::integer=rev, 'Foreign revision leaked';
    if rev=0 then assert snapshot->'config'='null'::jsonb;
    else assert snapshot->'config'=config, 'Company matrix was not shared'; end if;
    assert public.kpi_maturity_snapshot(2028)->'config'='null'::jsonb, 'Wrong year';
    begin
      perform * from qhse_policy_private.kpi_maturity;
      raise exception 'Direct table read allowed';
    exception when insufficient_privilege then null; end;
    if role_name in ('admin','direction') then
      foreach invalid in array array[
        null::jsonb, 'null'::jsonb, '[]'::jsonb, config-'pilots', config||'{"unknown":true}',
        jsonb_set(config,'{levels}','[]'),
        jsonb_set(config,'{levels,0,id}','"two"'),
        jsonb_set(config,'{levels,0,label}','"   "'),
        jsonb_set(config,'{levels,0,threshold}','0.99'),
        jsonb_set(config,'{levels,0,threshold}','100.1'),
        jsonb_set(config,'{levels,0,threshold}','"75"'),
        jsonb_set(config,'{levels,0,extra}','true'),
        jsonb_set(config,'{pilots}','["A", " A "]'),
        jsonb_set(config,'{pilots}','[null]'),
        jsonb_set(config,'{pilots}','[""]'),
        jsonb_set(config,'{tasks,0,id}','"t2"'),
        jsonb_set(config,'{tasks,0,processId}','""'),
        jsonb_set(config,'{tasks,0,section}','false'),
        jsonb_set(config,'{tasks,0,pilot}','null'),
        jsonb_set(config,'{tasks,0,task}','""'),
        jsonb_set(config,'{tasks,0,goals}','["missing"]'),
        jsonb_set(config,'{tasks,0,done}','["two","two"]'),
        jsonb_set(config,'{tasks,0,goals}','[false]'),
        jsonb_set(config,'{tasks,0,done}','null'),
        jsonb_set(config,'{tasks,0,extra}','true'),
        jsonb_set(config,'{tasks,1,category}','" "'),
        jsonb_set(config,'{tasks,1,done}','["one"]'),
        config #- '{tasks,0,goals}'
      ] loop
        begin
          perform public.kpi_save_maturity(2026,invalid,rev);
          raise exception 'Invalid matrix accepted: %', invalid;
        exception when invalid_parameter_value then null; end;
      end loop;
      begin perform public.kpi_maturity_snapshot(null); raise exception 'Missing year accepted'; exception when invalid_parameter_value then null; end;
      begin perform public.kpi_save_maturity(0,config,0); raise exception 'Bad year accepted'; exception when invalid_parameter_value then null; end;
      config := jsonb_set(config,'{tasks,0,pilot}',to_jsonb(role_name));
      rev := public.kpi_save_maturity(2026,config,rev);
      assert public.kpi_maturity_snapshot(2026)->'config'=config;
      begin
        perform public.kpi_save_maturity(2026,other_year,rev-1);
        raise exception 'Stale writer accepted';
      exception when serialization_failure then null; end;
      if role_name='admin' then
        assert public.kpi_save_maturity(2027,other_year,0)=1, 'Year should have its own revision';
      end if;
    else
      begin
        perform public.kpi_save_maturity(2026,config,rev);
        raise exception 'Reader changed matrix';
      exception when insufficient_privilege then null; end;
    end if;
    -- Restricted policy access: a permissible matrix write cannot create or
    -- replace references to objectives in the hidden module.
    begin
      perform public.kpi_save_maturity_objectives(2029,multi,0,jsonb_build_array(payload));
      raise exception 'Missing policy right allowed objective creation';
    exception when insufficient_privilege then null; end;
    begin
      perform public.kpi_save_maturity(2029,jsonb_set(multi,'{tasks,0,objectiveId}',to_jsonb(existing)),
        (public.kpi_maturity_snapshot(2029)->>'revision')::integer);
      raise exception 'Missing policy right allowed existing link';
    exception when insufficient_privilege then null; end;
    if role_name <> 'admin' then
      snapshot := public.kpi_maturity_snapshot(2029);
      assert not (snapshot#>'{config,tasks,0}' ? 'objectiveId'), 'Restricted snapshot leaked link';
      if role_name = 'direction' then
        begin
          perform public.kpi_save_maturity(2029, (snapshot->'config') #- '{tasks,0}', 1);
          raise exception 'Missing policy right allowed deletion of hidden link';
        exception when insufficient_privilege then null; end;
        assert public.kpi_save_maturity(2029, snapshot->'config', 1) = 2;
      end if;
    end if;
    execute 'reset role';
    update public.role_module_permissions set is_visible=true where role_key=role_name and module_key='qhsePolicy';
    execute 'set local role authenticated';
    if role_name='admin' then
      foreach invalid in array array[
        jsonb_set(multi,'{tasks,0,objectiveId}','null'),
        jsonb_set(multi,'{tasks,0,objectiveId}','"not-a-uuid"'),
        jsonb_set(multi,'{tasks,0,objectiveId}','"AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA"'),
        jsonb_set(config,'{tasks,1,objectiveId}',to_jsonb(existing)),
        jsonb_set(multi,'{tasks,0,objectiveId}',to_jsonb(foreign_objective)),
        jsonb_set(jsonb_set(multi,'{tasks,0,objectiveId}',to_jsonb(existing)),'{tasks,1,objectiveId}',to_jsonb(existing))
      ] loop
        begin
          perform public.kpi_save_maturity(2029,invalid,0);
          raise exception 'Invalid link accepted: %', invalid;
        exception when invalid_parameter_value then null; end;
      end loop;
      -- A failure on the second creation must undo the first one too.
      foreach invalid in array array[
        payload, payload||'{"taskId":"t2","followup":{"progress":14,"occurredOn":"2026-01-01","note":"Test","uploadIds":[]}}',
        payload||'{"taskId":"absent"}', payload||'{"taskId":"t2","indicatorId":"private.metric"}',
        (payload-'indicatorId')||'{"taskId":"t2","indicatorIds":["safety.tf","unknown"]}',
        payload||'{"taskId":"t2","initialProgress":101}', payload||'{"taskId":"t2","processId":"invalid"}'
      ] loop
        begin
          perform public.kpi_save_maturity_objectives(2029,multi,0,jsonb_build_array(payload,invalid));
          raise exception 'Invalid objective batch accepted';
        exception when invalid_parameter_value then null; end;
      end loop;
      assert public.kpi_maturity_snapshot(2029)->>'revision' = '0';
      execute 'reset role';
      assert (select count(*)=1 from public.qhse_policy_objectives where company_id=company);
      assert not exists(select 1 from public.qhse_policy_objective_updates where company_id=company);
      execute 'set local role authenticated';
      -- Link one existing objective and create another under the same revision.
      snapshot := public.kpi_save_maturity_objectives(2029,
        jsonb_set(multi,'{tasks,1,objectiveId}',to_jsonb(existing)),0,jsonb_build_array(payload));
      linked := snapshot->'config';
      objective := (linked#>>'{tasks,0,objectiveId}')::uuid;
      assert objective is not null and objective <> existing;
      assert linked#>>'{tasks,0,pilot}' = 'Capitaines GOURY';
      assert linked#>>'{tasks,0,task}' = multi#>>'{tasks,0,task}';
      assert snapshot->>'revision' = '1' and public.kpi_maturity_snapshot(2029)->'config'=linked;
      begin
        perform public.kpi_save_maturity_objectives(2029,multi,0,jsonb_build_array(payload));
        raise exception 'Duplicate from stale writer';
      exception when serialization_failure then null; end;
      begin
        perform public.kpi_save_maturity_objectives(2029,multi,1,jsonb_build_array(payload));
        raise exception 'Replaced existing objective while creating draft';
      exception when invalid_parameter_value then null; end;
      execute 'reset role';
      assert (select count(*)=2 from public.qhse_policy_objectives where company_id=company);
      assert exists(select 1 from public.qhse_policy_objectives o where o.id=objective and o.process_id=axis
        and o.title='Short title' and o.progress=37.5 and o.indicator_id='safety.tf' and o.due_on='2026-12-31');
      assert exists(select 1 from public.qhse_policy_objective_updates u where u.objective_id=objective
        and u.kind='initial' and u.progress=37.5 and u.owner_label='Capitaines GOURY');
      execute 'set local role authenticated';
      perform public.qhse_policy_archive_objective(objective,true,1);
      begin
        perform public.kpi_save_maturity(2030,linked,0);
        raise exception 'New link to archived objective accepted';
      exception when invalid_parameter_value then null; end;
    elsif role_name='direction' then
      assert public.kpi_maturity_snapshot(2029)->'config'=linked, 'Invisible links were lost';
      assert public.kpi_save_maturity(2029,linked #- '{tasks,0}',2)=3;
      execute 'reset role';
      assert exists(select 1 from public.qhse_policy_objectives o where o.id=objective and o.archived);
      assert exists(select 1 from public.qhse_policy_objective_updates u where u.objective_id=objective);
      execute 'set local role authenticated';
      -- Resolve structured owners on the server, ignore any stale label sent by the client.
      snapshot := public.kpi_save_maturity_objectives(2031,multi,0,jsonb_build_array(
        payload||jsonb_build_object('ownerKind','person','ownerPersonId',person),
        payload||jsonb_build_object('taskId','t2','ownerKind','vessel','ownerVesselId',vessel)
      ));
      assert snapshot#>>'{config,tasks,0,pilot}' = 'Marie Test';
      assert snapshot#>>'{config,tasks,1,pilot}' = 'Équipages Test vessel';
      assert snapshot#>>'{config,tasks,0,objectiveId}' <> snapshot#>>'{config,tasks,1,objectiveId}';
      -- Editing a task never advances progress without a follow-up. A missing
      -- indicator keeps the link. Null removes it. A new string replaces it.
      linked := snapshot->'config';
      edited_id := (linked#>>'{tasks,1,objectiveId}')::uuid;
      edit := (payload - 'indicatorId') || jsonb_build_object(
        'taskId','t2','id',edited_id,'expectedRevision',1,'initialProgress',null,
        'title','Updated task','ownerKind','person','ownerPersonId',person);
      followup := jsonb_build_object('progress',52.25,'occurredOn',current_date-1,'note','Progress note','uploadIds','[]'::jsonb);
      foreach invalid in array array[
        edit-'expectedRevision',edit||'{"expectedRevision":0}',edit||'{"initialProgress":12}',
        edit||jsonb_build_object('id',existing),edit||'{"followup":null}',
        edit||jsonb_build_object('followup',followup-'uploadIds'),
        edit||jsonb_build_object('followup',followup||'{"progress":105}'),
        edit||jsonb_build_object('followup',followup||'{"note":""}'),
        edit||jsonb_build_object('followup',followup||jsonb_build_object('uploadIds',jsonb_build_array(gen_random_uuid())))
      ] loop
        begin
          perform public.kpi_save_maturity_objectives(2031,linked,1,jsonb_build_array(invalid));
          raise exception 'Allowed an invalid objective change';
        exception when invalid_parameter_value then null; end;
      end loop;
      begin
        perform public.kpi_save_maturity_objectives(2031,linked,1,jsonb_build_array(edit||'{"expectedRevision":2}'));
        raise exception 'Allowed stale objective revision';
      exception when serialization_failure then null; end;
      assert public.kpi_maturity_snapshot(2031)->>'revision'='1';
      assert (select o.revision=1 and o.progress=37.5 and o.title='Short title'
        from public.qhse_policy_objectives o where o.id=edited_id);
      snapshot := public.kpi_save_maturity_objectives(2031,linked,1,jsonb_build_array(edit));
      linked := snapshot->'config';
      assert snapshot->>'revision'='2' and linked#>>'{tasks,1,task}'='Updated task';
      assert linked#>>'{tasks,1,pilot}'='Marie Test';
      assert (select o.revision=2 and o.progress=37.5 and o.indicator_id='safety.tf'
        from public.qhse_policy_objectives o where o.id=edited_id);
      assert (select count(*)=1 from public.qhse_policy_objective_updates where objective_id=edited_id);

      -- A failure after attachment finalization also rolls back the file and
      -- immutable history. The caller can retry with the same staged upload.
      attachment := public.qhse_policy_prepare_attachments(edited_id,
        '[{"file_name":"proof.pdf","mime_type":"application/pdf","size_bytes":4}]')->0;
      insert into storage.objects(bucket_id,name,owner_id,metadata)
        values('qhse-policy-attachments',attachment->>'storage_path',actor::text,'{"size":4,"mimetype":"application/pdf"}');
      followup := followup || jsonb_build_object('uploadIds',jsonb_build_array(attachment->>'id'));
      extras := jsonb_build_array(
        jsonb_build_object('kind','person','id',person,'label','Rejected spoof'),
        jsonb_build_object('kind','vessel','id',vessel,'label','Rejected spoof'),
        jsonb_build_object('kind','office','id',null,'label','  Control office  '));
      edit := edit || jsonb_build_object('expectedRevision',2,'additionalOwners',extras,'indicatorId',null,'followup',followup,
        'ownerKind','office','ownerPersonId',null,'ownerLabel','Chefs Mécaniciens GOURY');
      foreach invalid in array array[
        'null'::jsonb, '{}'::jsonb, extras||extras,
        jsonb_set(extras,'{0,id}',to_jsonb(former_person)),
        jsonb_set(extras,'{0,id}',to_jsonb(foreign_person)),
        jsonb_set(extras,'{1,id}','null'), jsonb_set(extras,'{2,id}',to_jsonb(person)),
        jsonb_set(extras,'{2,label}','"   "'), jsonb_set(extras,'{2,label}',to_jsonb(repeat('a',201))),
        jsonb_set(extras,'{2,label}','"chefs mécaniciens GOURY"'),
        jsonb_set(extras,'{2,label}','"Marie Test"')
      ] loop
        begin
          perform public.kpi_save_maturity_objectives(2031,linked,2,
            jsonb_build_array(edit||jsonb_build_object('additionalOwners',invalid)));
          raise exception 'Accepted invalid co-pilots';
        exception when invalid_parameter_value then null; end;
      end loop;
      begin
        perform public.kpi_save_maturity_objectives(2031,linked,2,jsonb_build_array(edit,payload||'{"taskId":"unknown"}'));
        raise exception 'Allowed invalid batch after a follow-up';
      exception when invalid_parameter_value then null; end;
      assert qhse_policy_private.storage_access(attachment->>'storage_path','delete');
      assert (select count(*)=1 from public.qhse_policy_objective_updates where objective_id=edited_id);
      snapshot := public.kpi_save_maturity_objectives(2031,linked,2,jsonb_build_array(edit));
      assert snapshot->>'revision'='3' and snapshot#>>'{config,tasks,1,pilot}'=
        'Chefs Mécaniciens GOURY · Marie Test · Équipages Test vessel · Control office';
      assert exists(select 1 from jsonb_array_elements(public.qhse_policy_snapshot()->'objectives') entry
        where entry->>'id'=edited_id::text and entry#>>'{additional_owners,0,label}'='Marie Test'
          and entry#>>'{additional_owners,1,label}'='Équipages Test vessel'
          and entry#>>'{additional_owners,2,label}'='Control office');
      assert (select o.revision=4 and o.progress=52.25 and o.indicator_id is null
        from public.qhse_policy_objectives o where o.id=edited_id);
      assert exists(select 1 from public.qhse_policy_attachments a join public.qhse_policy_objective_updates u on a.update_id=u.id
        where a.id=(attachment->>'id')::uuid and u.objective_id=edited_id and u.progress=52.25 and u.note='Progress note'
          and u.owner_label='Chefs Mécaniciens GOURY · Marie Test · Équipages Test vessel · Control office');
      assert not qhse_policy_private.storage_access(attachment->>'storage_path','delete');

      -- A compact policy title cannot silently truncate a long source task.
      linked := snapshot->'config';
      edit := payload||jsonb_build_object('id',linked#>>'{tasks,0,objectiveId}','expectedRevision',1,
        'initialProgress',null,'title','Shorter','indicatorId','safety.tg','ownerKind',null);
      snapshot := public.kpi_save_maturity_objectives(2031,jsonb_set(linked,'{tasks,0,task}','"Shorter"'),3,jsonb_build_array(edit));
      assert snapshot#>>'{config,tasks,0,task}'=multi#>>'{tasks,0,task}';
      assert snapshot#>>'{config,tasks,0,pilot}'='Marie Test';
      assert (select o.indicator_id='safety.tg' and o.title='Shorter' from public.qhse_policy_objectives o
        where o.id=(edit->>'id')::uuid);

      -- Attach and edit an existing policy objective in one action.
      assert public.kpi_save_maturity(2032,config,0)=1;
      edit := payload||jsonb_build_object('id',existing,'expectedRevision',1,'initialProgress',null,
        'followup',followup||'{"uploadIds":[]}');
      snapshot := public.kpi_save_maturity_objectives(2032,jsonb_set(config,'{tasks,0,objectiveId}',to_jsonb(existing)),
        1,jsonb_build_array(edit));
      assert snapshot#>>'{config,tasks,0,objectiveId}'=existing::text;
      assert (select o.progress=52.25 and o.revision=3 from public.qhse_policy_objectives o where o.id=existing);
      -- Policy-only edits retain co-pilots and never duplicate a promoted owner.
      perform public.qhse_policy_save_objective(edited_id,axis,'New primary','','',null,null,4,'person',person,null);
      assert (select jsonb_array_length(o.additional_owners)=2 from public.qhse_policy_objectives o where o.id=edited_id);
      perform public.qhse_policy_add_objective_update(edited_id,70,current_date-1,'New follow-up',5);
      assert exists(select 1 from public.qhse_policy_objective_updates u where u.objective_id=edited_id
        and u.progress=70 and u.owner_label='Marie Test · Équipages Test vessel · Control office');

      -- Ordered links belong to the policy objective. A second draft that
      -- omits the field must never inherit the first task's selection.
      snapshot := public.kpi_save_maturity_objectives(2034,multi,0,jsonb_build_array(
        (payload-'indicatorId')||'{"indicatorIds":["safety.tg","brevet.urgent","safety.tf"]}',
        (payload-'indicatorId')||'{"taskId":"t2"}'));
      linked := snapshot->'config';
      edited_id := (linked#>>'{tasks,0,objectiveId}')::uuid;
      assert (select o.indicator_id='safety.tg' and o.additional_indicator_ids=array['brevet.urgent','safety.tf']
        from public.qhse_policy_objectives o where o.id=edited_id);
      assert (select o.indicator_id is null and o.additional_indicator_ids='{}'
        from public.qhse_policy_objectives o where o.id=(linked#>>'{tasks,1,objectiveId}')::uuid);
      edit := (payload-'indicatorId')||jsonb_build_object('id',edited_id,'expectedRevision',1,'initialProgress',null);
      foreach invalid in array array[
        '{"indicatorIds":null}'::jsonb, '{"indicatorIds":"safety.tf"}', '{"indicatorIds":[null]}',
        '{"indicatorIds":[1]}', '{"indicatorIds":["safety.tf","safety.tf"]}', '{"indicatorIds":["unknown"]}',
        '{"indicatorId":null,"indicatorIds":[]}', '{"indicatorId":"safety.tf","indicatorIds":["safety.tg"]}'
      ] loop
        begin
          perform public.kpi_save_maturity_objectives(2034,linked,1,jsonb_build_array(edit||invalid));
          raise exception 'Invalid indicator selection accepted: %', invalid;
        exception when invalid_parameter_value then null; end;
      end loop;
      assert public.kpi_maturity_snapshot(2034)->>'revision'='1';
      snapshot := public.kpi_save_maturity_objectives(2034,linked,1,jsonb_build_array(edit));
      assert exists(select 1 from jsonb_array_elements(public.qhse_policy_snapshot()->'objectives') o
        where o->>'id'=edited_id::text and o->'indicator_ids'='["safety.tg","brevet.urgent","safety.tf"]');
      snapshot := public.kpi_save_maturity_objectives(2034,linked,2,jsonb_build_array(
        edit||'{"expectedRevision":2,"indicatorId":"safety.tf"}'));
      assert (select o.indicator_id='safety.tf' and o.additional_indicator_ids='{}'
        from public.qhse_policy_objectives o where o.id=edited_id);
      snapshot := public.kpi_save_maturity_objectives(2034,linked,3,jsonb_build_array(
        edit||jsonb_build_object('expectedRevision',3,'indicatorIds',array['brevet.urgent','safety.tf'],
          'followup',followup||'{"uploadIds":[]}')));
      assert (select o.indicator_id='brevet.urgent' and o.additional_indicator_ids=array['safety.tf']
        and o.revision=5 and o.progress=52.25 from public.qhse_policy_objectives o where o.id=edited_id);
      snapshot := public.kpi_save_maturity_objectives(2034,linked,4,jsonb_build_array(
        edit||'{"expectedRevision":5,"indicatorIds":[]}'));
      assert (select o.indicator_id is null and o.additional_indicator_ids='{}' and o.revision=6 and o.progress=52.25
        from public.qhse_policy_objectives o where o.id=edited_id);
      assert snapshot->>'revision'='5';

      -- New assignments need active people and vessels. Existing co-pilots
      -- can be kept after departure, implicitly or explicitly, or removed.
      snapshot := public.kpi_save_maturity_objectives(2033,multi,0,
        jsonb_build_array(payload||jsonb_build_object('additionalOwners',extras)));
      linked := snapshot->'config';
      edited_id := (linked#>>'{tasks,0,objectiveId}')::uuid;
      assert linked#>>'{tasks,0,pilot}'='Capitaines GOURY · Marie Test · Équipages Test vessel · Control office';
      execute 'reset role';
      update public.people set departed_on=current_date-1 where id=person;
      update public.vessels set active=false where id=vessel;
      execute 'set local role authenticated';
      edit := payload||jsonb_build_object('id',edited_id,'expectedRevision',1,'initialProgress',null);
      snapshot := public.kpi_save_maturity_objectives(2033,linked,1,jsonb_build_array(edit));
      assert snapshot->'config'=linked;
      snapshot := public.kpi_save_maturity_objectives(2033,linked,2,
        jsonb_build_array(edit||jsonb_build_object('expectedRevision',2,'additionalOwners',extras)));
      assert snapshot->'config'=linked;
      snapshot := public.kpi_save_maturity_objectives(2033,linked,3,
        jsonb_build_array(edit||'{"expectedRevision":3,"additionalOwners":[]}'));
      assert snapshot#>>'{config,tasks,0,pilot}'='Capitaines GOURY';
      assert (select o.additional_owners='[]' from public.qhse_policy_objectives o where o.id=edited_id);
      execute 'reset role';
      update public.qhse_policy_processes set archived=true where id=axis;
      execute 'set local role authenticated';
      begin
        perform public.kpi_save_maturity(2030,jsonb_set(multi,'{tasks,0,objectiveId}',to_jsonb(existing)),0);
        raise exception 'New link to archived policy axis accepted';
      exception when invalid_parameter_value then null; end;
    else
      begin
        perform public.kpi_save_maturity_objectives(2030,multi,0,jsonb_build_array(payload));
        raise exception 'Read-only profile wrote policy objectives';
      exception when insufficient_privilege then null; end;
    end if;
    assert public.kpi_maturity_snapshot(2027)->'config'=other_year;
    execute 'reset role';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='kpi';
    execute 'set local role authenticated';
    begin
      perform public.kpi_save_maturity_objectives(2030,multi,0,jsonb_build_array(payload));
      raise exception 'Hidden KPI policy write';
    exception when insufficient_privilege then null; end;
    begin perform public.kpi_maturity_snapshot(2026); raise exception 'Hidden KPI read'; exception when insufficient_privilege then null; end;
    begin perform public.kpi_save_maturity(2026,config,rev); raise exception 'Hidden KPI write'; exception when insufficient_privilege then null; end;
    execute 'reset role';
  end loop;
  assert (select revision=2 and m.config=fixture.config and updated_by is not null from qhse_policy_private.kpi_maturity m where company_id=company and year=2026);
  assert (select revision=91 and m.config=other_year from qhse_policy_private.kpi_maturity m where company_id=other_company and year=2026);
  assert not has_function_privilege('anon','public.kpi_save_maturity(integer,jsonb,integer)','EXECUTE');
  assert not has_function_privilege('anon','public.kpi_maturity_snapshot(integer)','EXECUTE');
  assert not has_function_privilege('anon','public.kpi_save_maturity_objectives(integer,jsonb,integer,jsonb)','EXECUTE');
  assert not has_function_privilege('anon','qhse_policy_private.save_kpi_maturity_objectives(integer,jsonb,integer,jsonb)','EXECUTE');
  assert not has_table_privilege('authenticated','qhse_policy_private.kpi_maturity','SELECT,INSERT,UPDATE,DELETE');
end $test$;

-- A policy follow-up and a combined matrix edit must each commit at most one
-- revision of the current campaign, independent of the year of this test run.
do $completion$
declare
  company bigint;
  actor uuid := gen_random_uuid();
  axis uuid;
  target uuid;
  second uuid;
  today date := (now() at time zone 'Europe/Paris')::date;
  campaign integer := extract(year from today)::integer;
  saved jsonb;
  config jsonb := '{
    "levels":[{"id":"a","label":"A","threshold":100},{"id":"b","label":"B","threshold":100},
              {"id":"c","label":"C","threshold":100}],
    "tasks":[
      {"id":"t1","processId":"quality","section":"","category":"","task":"First","pilot":"","goals":["b","a"],"done":["c","b"]},
      {"id":"t2","processId":"quality","section":"","category":"","task":"Second","pilot":"","goals":["a","b"],"done":[]},
      {"id":"t3","processId":"quality","section":"","category":"","task":"Third","pilot":"","goals":["b"],"done":[]}
    ], "pilots":[]
  }';
  draft jsonb;
  historical jsonb;
  completed jsonb;
  followup jsonb;
begin
  insert into public.companies(code,name) values('complete-'||gen_random_uuid(),'Test completion') returning id into company;
  insert into public.qhse_policy_processes(company_id,name) values(company,'Quality') returning id into axis;
  insert into auth.users(id,email) values(actor,actor||'@example.invalid');
  insert into public.profiles(id,email,display_name,active_company_id) values(actor,actor||'@example.invalid','Completion',company);
  insert into public.company_memberships(company_id,user_id,active) values(company,actor,true)
    on conflict (company_id,user_id) do update set active=true;
  insert into public.user_roles(user_id,company_id,role_key) values(actor,company,'admin');
  update public.role_module_permissions set is_visible=true where role_key='admin' and module_key in ('qhsePolicy','kpi');
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  draft := jsonb_build_object('taskId','t1','processId',axis,'title','First','ownerKind','office',
    'ownerLabel','Office','initialProgress',99.99,'indicatorId',null);
  saved := public.kpi_save_maturity_objectives(campaign,config,0,jsonb_build_array(
    draft, draft||'{"taskId":"t2","title":"Second","initialProgress":20}',
    draft||'{"taskId":"t3","title":"Third","initialProgress":100}'));
  config := saved->'config';
  target := (config#>>'{tasks,0,objectiveId}')::uuid;
  second := (config#>>'{tasks,1,objectiveId}')::uuid;
  assert saved->>'revision'='1' and config#>'{tasks,0,done}'='["c","b"]' and config#>'{tasks,2,done}'='["b"]';
  historical := jsonb_set(config,'{tasks,2,done}','[]');
  assert public.kpi_save_maturity(campaign-1,historical,0)=1;
  assert public.kpi_maturity_snapshot(campaign-1)->'config'=historical;

  -- The nested policy writer must not invalidate its enclosing matrix write.
  saved := public.kpi_save_maturity_objectives(campaign,config,1,jsonb_build_array(
    draft||jsonb_build_object('id',target,'expectedRevision',1,'initialProgress',null,
      'followup',jsonb_build_object('progress',100,'occurredOn',today,'note','Done','uploadIds','[]'::jsonb))));
  config := saved->'config';
  assert saved->>'revision'='2' and config#>'{tasks,0,done}'='["c","b","a"]';
  assert public.kpi_maturity_snapshot(campaign)->'config'=config;
  assert config#>'{tasks,1,done}'='[]';
  assert public.kpi_save_maturity(campaign,jsonb_set(config,'{tasks,0,done}','["c"]'),2)=3;
  assert public.kpi_maturity_snapshot(campaign)->'config'=config;

  perform public.qhse_policy_add_objective_update(second,100,today,'Policy progress',1);
  saved := public.kpi_maturity_snapshot(campaign);
  assert saved->>'revision'='4' and saved#>'{config,tasks,1,done}'='["a","b"]';
  begin
    perform public.kpi_save_maturity(campaign,config,3);
    raise exception 'Stale matrix accepted after progress changed';
  exception when serialization_failure then null; end;
  perform public.qhse_policy_add_objective_update(second,100,today,'Already done',2);
  perform public.qhse_policy_add_objective_update(second,75,today,'Reassessment',3);
  assert public.kpi_maturity_snapshot(campaign)=saved, 'Repeated 100 or lower progress altered existing checks';
  assert public.kpi_save_maturity(campaign,config,4)=5;
  perform public.qhse_policy_add_objective_update_with_attachments(second,100,today,'Policy with uploads',4,'{}');
  saved := public.kpi_maturity_snapshot(campaign);
  assert saved->>'revision'='6' and saved#>'{config,tasks,1,done}'='["a","b"]';
  assert public.kpi_maturity_snapshot(campaign-1)->'config'=historical;
  assert public.kpi_maturity_snapshot(campaign-1)->>'revision'='1';

  -- A writer with only one of the modules cannot infer or update hidden data.
  execute 'reset role';
  update public.role_module_permissions set is_visible=false where role_key='admin' and module_key='qhsePolicy';
  execute 'set local role authenticated';
  config := public.kpi_maturity_snapshot(campaign)->'config';
  assert not (config#>'{tasks,1}' ? 'objectiveId');
  config := jsonb_set(config,'{tasks,1,done}','[]');
  assert public.kpi_save_maturity(campaign,config,6)=7;
  assert public.kpi_maturity_snapshot(campaign)->'config'=config;
  execute 'reset role';
  update public.role_module_permissions set is_visible=module_key='qhsePolicy'
    where role_key='admin' and module_key in ('qhsePolicy','kpi');
  execute 'set local role authenticated';
  perform public.qhse_policy_add_objective_update(second,100,today,'Policy only',5);
  execute 'reset role';
  assert (select m.revision=7 and m.config#>'{tasks,1,done}'='[]' from qhse_policy_private.kpi_maturity m
    where m.company_id=company and m.year=campaign);
  update public.role_module_permissions set is_visible=true where role_key='admin' and module_key='kpi';
  update public.qhse_policy_objectives set archived=true where id=second;
  update public.qhse_policy_processes set archived=true where id=axis;
  execute 'set local role authenticated';
  config := jsonb_set(public.kpi_maturity_snapshot(campaign)->'config','{tasks,0,done}','[]');
  assert public.kpi_save_maturity(campaign,config,7)=8;
  assert public.kpi_maturity_snapshot(campaign)->'config'=config, 'Archived axis affected completion';
  execute 'reset role';
  update public.qhse_policy_processes set archived=false where id=axis;
  execute 'set local role authenticated';
  assert public.kpi_save_maturity(campaign,config,8)=9;
  saved := public.kpi_maturity_snapshot(campaign);
  assert saved#>'{config,tasks,0,done}'='["b","a"]' and saved#>'{config,tasks,1,done}'='[]',
    'Only the active objective of the restored axis should complete its targets';

  -- The initial history doubles as the completion entry for a new task.
  config := jsonb_set(config,'{tasks}','[
    {"id":"t4","processId":"quality","section":"","category":"","task":"Fourth","pilot":"","goals":["a"],"done":["a"]},
    {"id":"t5","processId":"quality","section":"","category":"","task":"Fifth","pilot":"","goals":["a","b"],"done":["c","b"]},
    {"id":"t6","processId":"quality","section":"","category":"","task":"Sixth","pilot":"","goals":[],"done":["a"]}
  ]');
  draft := draft||'{"taskId":"t4","title":"Fourth","initialProgress":42}';
  begin
    perform public.kpi_save_maturity_objectives(campaign,config,9,jsonb_build_array(draft||'{"initialProgress":101}'));
    raise exception 'Automatic completion accepted invalid initial progress';
  exception when invalid_parameter_value then null; end;
  saved := public.kpi_save_maturity_objectives(campaign,config,9,jsonb_build_array(
    draft, draft||'{"taskId":"t5","title":"Fifth"}', draft||'{"taskId":"t6","title":"Sixth"}'));
  config := saved->'config';
  target := (config#>>'{tasks,0,objectiveId}')::uuid;
  second := (config#>>'{tasks,1,objectiveId}')::uuid;
  assert saved->>'revision'='10';
  assert (select count(*)=1 and bool_and(kind='initial' and progress=100)
    from public.qhse_policy_objective_updates where objective_id=target);
  assert (select progress=42 from public.qhse_policy_objectives where id=(config#>>'{tasks,2,objectiveId}')::uuid);

  -- An unrelated edit after a manual reassessment, removing a target,
  -- checking a non-target or completing another year cannot close an objective.
  perform public.qhse_policy_add_objective_update(target,51,today,'Reopened',1);
  assert public.kpi_save_maturity(campaign,jsonb_set(config,'{tasks,1,goals}','["b"]'),10)=11;
  assert public.kpi_save_maturity(campaign,config,11)=12;
  completed := jsonb_set(config,'{tasks,1,done}','["c","a","b"]');
  assert public.kpi_save_maturity(campaign-1,completed,1)=2;
  assert public.kpi_save_maturity(campaign+1,completed,0)=1;
  assert (select progress=51 and revision=2 from public.qhse_policy_objectives where id=target);
  assert (select progress=42 and revision=1 from public.qhse_policy_objectives where id=second);
  begin
    perform public.kpi_save_maturity(campaign,completed,11);
    raise exception 'Stale completion accepted';
  exception when serialization_failure then null; end;
  assert public.kpi_save_maturity(campaign,completed,12)=13;
  assert public.kpi_save_maturity(campaign,completed,13)=14;
  assert (select progress=100 and revision=2 from public.qhse_policy_objectives where id=second);
  assert (select count(*)=1 and bool_and(progress=100 and occurred_on=today and actor_id=actor
    and note='Tous les niveaux visés de la tâche sont réalisés.')
    from public.qhse_policy_objective_updates where objective_id=second and kind='progress');

  -- Two simultaneous completions: one automatic, one with an explicit note.
  -- Failure later in the batch must leave both objectives and matrix intact.
  perform public.qhse_policy_add_objective_update(second,65,today,'Reopened',2);
  config := jsonb_set(config,'{tasks,0,done}','[]');
  assert public.kpi_save_maturity(campaign,config,14)=15;
  followup := jsonb_build_object('progress',70,'occurredOn',today-1,'note','My note','uploadIds','[]'::jsonb);
  draft := draft||jsonb_build_object('id',target,'expectedRevision',2,'initialProgress',null,'followup',followup);
  begin
    perform public.kpi_save_maturity_objectives(campaign,completed,15,
      jsonb_build_array(jsonb_set(draft,'{followup,progress}','99.999')));
    raise exception 'Automatic completion accepted invalid manual progress';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.kpi_save_maturity_objectives(campaign,completed,15,
      jsonb_build_array(draft,draft||'{"taskId":"missing"}'));
    raise exception 'Invalid second draft accepted';
  exception when invalid_parameter_value then null; end;
  assert public.kpi_maturity_snapshot(campaign)->'config'=config;
  assert (select revision=2 and progress=51 from public.qhse_policy_objectives where id=target);
  assert (select revision=3 and progress=65 from public.qhse_policy_objectives where id=second);
  saved := public.kpi_save_maturity_objectives(campaign,completed,15,jsonb_build_array(draft));
  assert saved->>'revision'='16' and saved->'config'=completed;
  assert (select revision=4 and progress=100 from public.qhse_policy_objectives where id=target);
  assert (select revision=4 and progress=100 from public.qhse_policy_objectives where id=second);
  assert (select count(*)=1 and bool_and(note='My note' and occurred_on=today-1)
    from public.qhse_policy_objective_updates where objective_id=target and progress=100 and kind='progress');

  -- Neither a KPI-only editor nor a completion on an archived objective/axis
  -- can add an entry to the policy history.
  perform public.qhse_policy_add_objective_update(target,50,today,'Reopened',4);
  perform public.qhse_policy_add_objective_update(second,60,today,'Reopened',4);
  assert public.kpi_save_maturity(campaign,config,16)=17;
  execute 'reset role';
  update public.role_module_permissions set is_visible=false where role_key='admin' and module_key='qhsePolicy';
  execute 'set local role authenticated';
  assert public.kpi_save_maturity(campaign,completed #- '{tasks,0,objectiveId}' #- '{tasks,1,objectiveId}'
    #- '{tasks,2,objectiveId}',17)=18;
  execute 'reset role';
  update public.role_module_permissions set is_visible=true where role_key='admin' and module_key='qhsePolicy';
  update public.qhse_policy_objectives set archived=true where id=second;
  execute 'set local role authenticated';
  assert public.kpi_save_maturity(campaign,config,18)=19;
  assert public.kpi_save_maturity(campaign,jsonb_set(completed,'{tasks,0,done}','[]'),19)=20;
  execute 'reset role';
  update public.qhse_policy_processes set archived=true where id=axis;
  execute 'set local role authenticated';
  assert public.kpi_save_maturity(campaign,completed,20)=21;
  execute 'reset role';
  assert (select revision=5 and progress=50 from public.qhse_policy_objectives where id=target);
  assert (select revision=5 and progress=60 from public.qhse_policy_objectives where id=second);
  assert not has_function_privilege('authenticated','qhse_policy_private.maturity_task_progress(integer,jsonb,jsonb,numeric)','EXECUTE');
  assert not has_function_privilege('anon','qhse_policy_private.maturity_task_progress(integer,jsonb,jsonb,numeric)','EXECUTE');
  assert not has_function_privilege('authenticated','qhse_policy_private.complete_maturity_goals(bigint,jsonb,uuid)','EXECUTE');
  assert not has_function_privilege('anon','qhse_policy_private.record_policy_progress(uuid,numeric,date,text,integer,uuid[])','EXECUTE');
end $completion$;
rollback;
select 'KPI_MATURITY_TEST_PASS' as result;
