-- Real Auth identities and membership fixtures, independent of simulated UI roles.
begin;
-- The local bootstrap omits this grant needed by the historical project-files
-- policy on storage.objects. Keep it scoped to this rolled-back fixture.
grant select(bucket_name,object_path,company_id) on public.project_billing_documents to authenticated;
-- Storage metadata fixtures only, all enclosed by the final rollback.
select set_config('storage.allow_delete_query','true',true);
do $test$
declare
  company bigint; foreign_company bigint; actor uuid; role_name text; i integer:=0;
  safety_text uuid; transport_text uuid; foreign_text uuid; review_id uuid; review_started timestamptz;
  created_text uuid; affected integer; original_title text;
  archived_text uuid; archived_review uuid; active_seeds integer;
  file_text uuid; file_review uuid; temporary_text uuid;
  first_path text; current_path text; staged_path text; temporary_path text;
  bucket constant text := 'regulatory-attachments';
  file_meta constant jsonb := '{"size":4096,"mimetype":"application/octet-stream"}';
begin
  select id into strict company from public.companies where code='bbtm';
  assert exists(select 1 from storage.buckets where id=bucket and not public and file_size_limit=20971520
    and 'application/octet-stream'=any(allowed_mime_types)), 'Incorrect regulatory bucket configuration';
  first_path := company||'/safety/'||gen_random_uuid();
  current_path := company||'/safety/'||gen_random_uuid();
  staged_path := company||'/safety/'||gen_random_uuid();
  insert into public.companies(id,code,name) overriding system value
    values(-214160,'regulatory-fixture-'||gen_random_uuid(),'Regulatory foreign fixture') returning id into foreign_company;
  select count(*) into active_seeds from public.regulatory_texts
    where company_id=company and id::text like 'd1600000-%' and deleted_at is null;
  insert into public.regulatory_texts(company_id,category,title,url) values(company,'safety','Safety fixture','https://example.invalid/safety') returning id into safety_text;
  insert into public.regulatory_texts(company_id,category,title,url) values(company,'transport','Transport fixture','https://example.invalid/transport') returning id into transport_text;
  insert into public.regulatory_texts(company_id,category,title,url,is_primary)
    values(foreign_company,'transport','Foreign fixture','https://example.invalid/foreign',true) returning id into foreign_text;
  update public.role_module_permissions set is_visible=true where module_key in ('regulatoryLibrary','regulatorySafety','regulatoryTransport');
  update public.role_module_permissions set is_visible=true where role_key='admin' and module_key='admin';
  foreach role_name in array array['admin','direction','armement','capitaine','marin'] loop
    i:=i+1;
    actor:=('d2140000-0000-4000-8000-00000000000'||i)::uuid;
    insert into auth.users(id,email) values(actor,'regulatory-'||role_name||'@example.invalid');
    insert into public.profiles(id,email,display_name,active_company_id) values(actor,'regulatory-'||role_name||'@example.invalid','Regulatory '||role_name,company);
    insert into public.company_memberships(company_id,user_id,active) values(company,actor,true) on conflict(company_id,user_id) do update set active=true;
    insert into public.user_roles(user_id,company_id,role_key) values(actor,company,role_name);
    perform set_config('request.jwt.claim.sub',actor::text,true);
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    assert public.regulatory_library_has_access('safety'), 'Enabled safety module not readable';
    assert public.regulatory_library_has_access('transport'), 'Enabled transport module not readable';
    assert (select count(*)=2 from public.regulatory_texts where id in (safety_text,transport_text)), 'Role cannot read references';
    assert not exists(select 1 from public.regulatory_texts where id=foreign_text), 'Foreign company reference leaked';
    assert (select count(*)=active_seeds from public.regulatory_texts where id::text like 'd1600000-%'), 'Active supplied source links missing';
    temporary_path := company||'/transport/'||gen_random_uuid();
    if role_name='admin' then
      insert into public.regulatory_texts(category) values('safety') returning id into file_text;
      assert exists(select 1 from public.regulatory_texts where id=file_text and title='Référence sans titre'
        and url='' and attachment_path is null), 'Empty reference has incorrect defaults';
      insert into storage.objects(bucket_id,name,owner_id,metadata) values
        (bucket,first_path,actor::text,'{"size":20971520,"mimetype":"application/pdf"}'),
        (bucket,current_path,actor::text,file_meta), (bucket,staged_path,actor::text,file_meta);
      assert not exists(select 1 from storage.objects where bucket_id=bucket and name=first_path), 'Unattached upload readable';
      begin
        insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,company||'/safety/not-a-uuid.pdf',actor::text,file_meta);
        raise exception 'Invalid object key accepted';
      exception when insufficient_privilege then null; end;
      begin
        insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,temporary_path,gen_random_uuid()::text,file_meta);
        raise exception 'Forged owner allowed';
      exception when insufficient_privilege then null; end;
      begin
        insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,foreign_company||'/safety/'||gen_random_uuid(),actor::text,file_meta);
        raise exception 'Upload to another company allowed';
      exception when insufficient_privilege then null; end;
      begin
        insert into public.regulatory_texts(category,attachment_path,attachment_name) values('transport',first_path,'Autre rubrique.pdf');
        raise exception 'Attached an upload staged for another category';
      exception when insufficient_privilege then null; end;
      begin
        update public.regulatory_texts set attachment_path=first_path, attachment_name='executable.exe' where id=file_text;
        raise exception 'Invalid attachment extension accepted';
      exception when check_violation then null; end;
      begin
        update public.regulatory_texts set attachment_path=first_path, attachment_name='../test.pdf' where id=file_text;
        raise exception 'Attachment name with path accepted';
      exception when check_violation then null; end;
      begin
        insert into storage.objects(bucket_id,name,owner_id,metadata)
          values(bucket,temporary_path,actor::text,'{"size":20971521,"mimetype":"application/pdf"}');
        insert into public.regulatory_texts(category,attachment_path,attachment_name) values('transport',temporary_path,'Test.pdf');
        raise exception 'Oversized attachment accepted';
      exception when check_violation then null; end;
      update public.regulatory_texts set title='  ',url='',attachment_path=first_path,attachment_name='Article.PDF' where id=file_text;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,url_snapshot) values(file_text,false,'');
        raise exception 'Attachment token can be omitted for an attached file';
      exception when serialization_failure then null; end;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,url_snapshot,attachment_path_snapshot,attachment_name_snapshot)
          values(file_text,false,'',first_path,'Forged.pdf');
        raise exception 'Client-supplied filename snapshot accepted';
      exception when insufficient_privilege then null; end;
      insert into public.regulatory_reviews(text_id,has_updates,url_snapshot,attachment_path_snapshot)
        values(file_text,false,'',first_path) returning id into file_review;
      update public.regulatory_texts set attachment_path=current_path,attachment_name='Article modifié.docx' where id=file_text;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,url_snapshot,attachment_path_snapshot)
          values(file_text,false,'',first_path);
        raise exception 'Stale attachment certified';
      exception when serialization_failure then null; end;
      assert not public.delete_regulatory_text(file_text,'safety','Référence sans titre',''), 'Deletion ignored new attachment';
      assert not public.delete_regulatory_text(file_text,'safety','Référence sans titre','',first_path), 'Deletion ignored replaced attachment';
      begin
        insert into public.regulatory_texts(category,attachment_path,attachment_name) values('safety',first_path,'Autre.pdf');
        raise exception 'Reused reviewed file for another reference';
      exception when insufficient_privilege then null; end;
      perform set_config('storage.operation','storage.object.delete_many',true);
      delete from storage.objects where bucket_id=bucket and name in (first_path,current_path);
      get diagnostics affected=row_count; assert affected=0, 'Deleted a current or historical file';
      perform set_config('storage.operation','',true);
    elsif role_name in ('direction','armement') then
      begin
        insert into public.regulatory_texts(category,attachment_path,attachment_name) values('safety',staged_path,'Autre.pdf');
        raise exception 'Linked another user’s upload';
      exception when insufficient_privilege then null; end;
      perform set_config('storage.operation','storage.object.delete_many',true);
      delete from storage.objects where bucket_id=bucket and name=staged_path;
      get diagnostics affected=row_count; assert affected=0, 'Another user’s upload was discarded';
      perform set_config('storage.operation','',true);
      -- A different manager can move the text without reuploading the file.
      update public.regulatory_texts set category='transport',attachment_path=current_path where id=file_text;
      get diagnostics affected=row_count; assert affected=1, 'Cannot move reference with attachment';
      assert (select count(*)=2 from storage.objects where bucket_id=bucket and name in (first_path,current_path)), 'Move lost current or historical attachment';
      execute 'reset role';
      update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='regulatoryTransport';
      execute 'set local role authenticated';
      assert not exists(select 1 from storage.objects where bucket_id=bucket and name in (first_path,current_path)), 'Moved files still use original category visibility';
      execute 'reset role';
      update public.role_module_permissions set is_visible=true where role_key=role_name and module_key='regulatoryTransport';
      execute 'set local role authenticated';
      update public.regulatory_texts set category='safety' where id=file_text;
    end if;
    assert exists(select 1 from public.regulatory_reviews where id=file_review and url_snapshot=''
      and title_snapshot='Référence sans titre' and attachment_path_snapshot=first_path
      and attachment_name_snapshot='Article.PDF'), 'File snapshot altered or missing';
    assert (select count(*)=2 from storage.objects where bucket_id=bucket and name in (first_path,current_path,staged_path)), 'Wrong file visibility';
    update storage.objects set metadata='{}' where bucket_id=bucket and name=current_path;
    get diagnostics affected=row_count; assert affected=0, 'Published object editable';
    if role_name in ('admin','direction','armement') then
      insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,temporary_path,actor::text,file_meta);
      insert into public.regulatory_texts(category,attachment_path,attachment_name)
        values('transport',temporary_path,'Données.csv') returning id into temporary_text;
      update public.regulatory_texts set attachment_path=null,attachment_name=null where id=temporary_text;
      begin
        insert into public.regulatory_texts(category,attachment_path,attachment_name) values('transport',temporary_path,'Copie.csv');
        raise exception 'Detached object reused for another reference';
      exception when insufficient_privilege then null; end;
      perform set_config('storage.operation','storage.object.delete_many',true);
      delete from storage.objects where bucket_id=bucket and name=temporary_path;
      get diagnostics affected=row_count; assert affected=1, 'Detached file cleanup failed';
      temporary_path := company||'/transport/'||gen_random_uuid();
      insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,temporary_path,actor::text,file_meta);
      delete from storage.objects where bucket_id=bucket and name=temporary_path;
      get diagnostics affected=row_count; assert affected=1, 'Failed upload cleanup denied';
      if role_name='admin' then
        temporary_path := company||'/transport/'||gen_random_uuid();
        insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,temporary_path,actor::text,file_meta);
        update public.regulatory_texts set attachment_path=temporary_path,attachment_name='Archive.ods' where id=temporary_text;
        assert public.delete_regulatory_text(temporary_text,'transport','Référence sans titre','',temporary_path), 'Confirmed attachment removal failed';
        delete from storage.objects where bucket_id=bucket and name=temporary_path;
        get diagnostics affected=row_count; assert affected=0, 'Deleted archived file';
      end if;
      perform set_config('storage.operation','',true);
      assert not exists(select 1 from storage.objects where bucket_id=bucket and name=temporary_path), 'Archived or detached file still accessible';
    else
      begin
        insert into storage.objects(bucket_id,name,owner_id,metadata) values(bucket,temporary_path,actor::text,file_meta);
        raise exception 'Crew uploaded a regulatory attachment';
      exception when insufficient_privilege then null; end;
    end if;
    -- Each independent account can set the same preferences without affecting the others.
    assert not exists(select 1 from public.regulatory_favorites), 'Another account’s favorites leaked';
    assert public.set_regulatory_favorite(safety_text,true), 'Cannot favorite a safety link';
    assert public.set_regulatory_favorite(safety_text,true), 'Repeated favorite failed';
    assert public.set_regulatory_favorite(transport_text,true), 'Cannot favorite a transport link';
    assert (select count(*)=2 from public.regulatory_favorites), 'Expected two personal favorites';
    assert not public.set_regulatory_favorite(safety_text,false), 'Cannot remove personal favorite';
    assert not public.set_regulatory_favorite(safety_text,false), 'Repeated removal failed';
    assert not exists(select 1 from public.regulatory_favorites where text_id=safety_text), 'Favorite still present';
    assert public.set_regulatory_favorite(safety_text,true), 'Cannot add favorite again';
    delete from public.regulatory_favorites where user_id<>actor;
    get diagnostics affected=row_count; assert affected=0, 'Another account’s favorite was deleted';
    begin
      insert into public.regulatory_favorites(user_id,text_id) values(gen_random_uuid(),safety_text);
      raise exception 'User-supplied favorite owner allowed';
    exception when insufficient_privilege then null; end;
    begin
      perform public.set_regulatory_favorite(foreign_text,true);
      raise exception 'Foreign company favorite allowed';
    exception when insufficient_privilege then null; end;
    begin
      insert into public.regulatory_favorites(text_id) values(foreign_text);
      raise exception 'Direct foreign company favorite allowed';
    exception when insufficient_privilege then null; end;
    begin
      perform public.set_regulatory_favorite(safety_text,null);
      raise exception 'Missing favorite state accepted';
    exception when invalid_parameter_value then null; end;
    begin
      update public.regulatory_texts set deleted_at=clock_timestamp(),deleted_by=actor where id=transport_text;
      raise exception 'Direct deletion columns writable by %', role_name;
    exception when insufficient_privilege then null; end;
    begin
      delete from public.regulatory_texts where id=transport_text;
      raise exception 'Direct hard delete granted to %', role_name;
    exception when insufficient_privilege then null; end;
    if role_name <> 'admin' then
      begin
        perform public.delete_regulatory_text(transport_text,'transport','Transport fixture','https://example.invalid/transport');
        raise exception 'Non-administrator deletion allowed for %', role_name;
      exception when insufficient_privilege then null; end;
    end if;
    if role_name in ('admin','direction','armement') then
      assert public.regulatory_library_has_access('safety',true), 'Manager cannot manage safety';
      insert into public.regulatory_texts(category,title,url) values('safety','New '||role_name,'https://example.invalid/new-'||role_name) returning id into created_text;
      update public.regulatory_texts set title='Edited '||role_name where id=safety_text;
      get diagnostics affected=row_count; assert affected=1, 'Manager cannot edit reference';
      select title into original_title from public.regulatory_texts where id=safety_text;
      review_started:=clock_timestamp();
      insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(safety_text,true,'Recorded observation '||role_name,'https://example.invalid/safety') returning id into review_id;
      assert (select reviewer_id=actor and reviewer_name='Regulatory '||role_name and reviewed_at>=review_started
        and title_snapshot=original_title and url_snapshot='https://example.invalid/safety' from public.regulatory_reviews where id=review_id), 'Server review identity/date/source snapshot incorrect';
      update public.regulatory_texts set title='After review '||role_name where id=safety_text;
      assert (select title_snapshot=original_title from public.regulatory_reviews where id=review_id), 'Historical source snapshot was changed';
      insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(transport_text,false,'','https://example.invalid/transport');
      -- Another manager replaced URL A while this reviewer still has A open.
      update public.regulatory_texts set url='https://example.invalid/replaced-'||role_name where id=created_text;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot)
        values(created_text,false,'','https://example.invalid/new-'||role_name);
        raise exception 'Review of old source certified the replacement URL';
      exception when serialization_failure then
        assert sqlerrm='REGULATORY_SOURCE_CHANGED', 'Stale source did not return the dedicated error';
      end;
      assert not exists(select 1 from public.regulatory_reviews where text_id=created_text), 'Rejected stale-source review was persisted';
      begin
        insert into public.regulatory_reviews(text_id,has_updates,updates) values(created_text,false,'');
        raise exception 'Review without an expected source URL accepted';
      exception when serialization_failure then
        assert sqlerrm='REGULATORY_SOURCE_CHANGED', 'Missing source URL did not return the dedicated error';
      end;
      insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot)
      values(created_text,false,'','https://example.invalid/replaced-'||role_name) returning id into review_id;
      assert (select url_snapshot='https://example.invalid/replaced-'||role_name and reviewer_id=actor from public.regulatory_reviews where id=review_id), 'Fresh review did not certify the reopened source';
      if role_name='admin' then
        assert not public.delete_regulatory_text(foreign_text,'transport','Foreign fixture','https://example.invalid/foreign'), 'Foreign company deletion';
        assert not public.delete_regulatory_text(created_text,'safety','New admin','https://example.invalid/new-admin'), 'Stale URL accepted';
        assert not public.delete_regulatory_text(created_text,'safety','Old title','https://example.invalid/replaced-admin'), 'Stale title accepted';
        assert not public.delete_regulatory_text(created_text,'transport','New admin','https://example.invalid/replaced-admin'), 'Stale category accepted';
        archived_text:=created_text;
        archived_review:=review_id;
        assert public.set_regulatory_favorite(archived_text,true), 'Cannot favorite a reviewed reference';
        assert public.delete_regulatory_text(archived_text,'safety','New admin','https://example.invalid/replaced-admin'), 'Admin cannot delete reviewed reference';
        assert not public.delete_regulatory_text(archived_text,'safety','New admin','https://example.invalid/replaced-admin'), 'Repeated deletion succeeded';
        assert exists(select 1 from public.regulatory_texts where id=safety_text), 'Unrelated link removed';
        execute 'reset role';
        assert exists(select 1 from public.regulatory_texts where id=archived_text and deleted_at is not null and deleted_by=actor), 'Deletion attribution missing';
        assert exists(select 1 from public.regulatory_reviews where id=archived_review and text_id=archived_text
          and title_snapshot='New admin' and url_snapshot='https://example.invalid/replaced-admin'), 'Archived review lost or rewritten';
        update public.role_module_permissions set is_visible=false where role_key='admin' and module_key='admin';
        execute 'set local role authenticated';
        begin
          perform public.delete_regulatory_text(transport_text,'transport','Transport fixture','https://example.invalid/transport');
          raise exception 'Deletion allowed without Administration';
        exception when insufficient_privilege then null; end;
        execute 'reset role';
        update public.role_module_permissions set is_visible=true where role_key='admin' and module_key='admin';
        execute 'set local role authenticated';
      end if;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,updates,reviewed_at,reviewer_name)
        values(safety_text,false,'','2099-01-01','Forged identity');
        raise exception 'Client supplied review date/reviewer accepted';
      exception when insufficient_privilege then null; end;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(safety_text,true,'','https://example.invalid/safety');
        raise exception 'Empty update list accepted';
      exception when check_violation then null; end;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(foreign_text,false,'','https://example.invalid/foreign');
        raise exception 'Foreign review accepted';
      exception when insufficient_privilege then null; end;
      begin
        insert into public.regulatory_texts(category,title,url,company_id) values('safety','Foreign','https://example.invalid/',foreign_company);
        raise exception 'Foreign company insert accepted';
      exception when insufficient_privilege then null; end;
      begin
        update public.regulatory_texts set company_id=foreign_company where id=safety_text;
        raise exception 'Company identity editable';
      exception when insufficient_privilege then null; end;
      foreach original_title in array array['javascript:alert(1)','http://example.invalid/','https://name:secret@example.invalid/','https://name@example.invalid/','https://example.invalid/a b','https://example.invalid'||chr(92)||'bad'] loop
        begin
          insert into public.regulatory_texts(category,title,url) values('safety','Unsafe link',original_title);
          raise exception 'Unsafe URL accepted: %',original_title;
        exception when check_violation then null; end;
      end loop;
    else
      assert not public.regulatory_library_has_access('safety',true), 'Marin/Capitaine management granted';
      assert exists(select 1 from public.regulatory_reviews where text_id=safety_text), 'Marin/Capitaine cannot read shared review history';
      update public.regulatory_texts set title='Forbidden' where id=safety_text;
      get diagnostics affected=row_count; assert affected=0, 'Reader edited a reference';
      begin
        insert into public.regulatory_texts(category,title,url) values('safety','Forbidden','https://example.invalid/');
        raise exception 'Reader inserted a reference';
      exception when insufficient_privilege then null; end;
      begin
        insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(safety_text,false,'','https://example.invalid/safety');
        raise exception 'Reader recorded a review';
      exception when insufficient_privilege then null; end;
    end if;
    assert not exists(select 1 from public.regulatory_texts where id=archived_text), 'Deleted link visible';
    assert not exists(select 1 from public.regulatory_favorites where text_id=archived_text), 'Deleted link still listed as favorite';
    begin
      perform public.set_regulatory_favorite(archived_text,true);
      raise exception 'Deleted link can be favorited';
    exception when insufficient_privilege then null; end;
    assert not exists(select 1 from public.regulatory_reviews where text_id=archived_text), 'Archived history visible';
    update public.regulatory_texts set title='Stale edit' where id=archived_text;
    get diagnostics affected=row_count; assert affected=0, 'Archived source editable';
    begin
      insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(archived_text,false,'','https://example.invalid/replaced-admin');
      raise exception 'New review of deleted link allowed';
    exception when insufficient_privilege then null; end;
    begin
      update public.regulatory_reviews set updates='Modified history' where text_id=safety_text;
      raise exception 'Review history editable';
    exception when insufficient_privilege then null; end;
    begin
      delete from public.regulatory_reviews where text_id=safety_text;
      raise exception 'Review history deletable';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='regulatorySafety';
    execute 'set local role authenticated';
    assert not public.regulatory_library_has_access('safety'), 'Hidden category still readable';
    assert public.regulatory_library_has_access('transport'), 'Hiding safety also hides transport';
    assert not exists(select 1 from public.regulatory_texts where id=safety_text), 'Hidden category references leaked';
    assert not exists(select 1 from public.regulatory_reviews where text_id=safety_text), 'Hidden category review history leaked';
    assert not exists(select 1 from storage.objects where bucket_id=bucket and name in (first_path,current_path)), 'Hidden category attachment leaked';
    assert exists(select 1 from public.regulatory_reviews where text_id=transport_text), 'Transport history unavailable';
    assert not exists(select 1 from public.regulatory_favorites where text_id=safety_text), 'Hidden category favorite leaked';
    assert exists(select 1 from public.regulatory_favorites where text_id=transport_text), 'Accessible transport favorite lost';
    begin
      perform public.set_regulatory_favorite(safety_text,false);
      raise exception 'Hidden category favorite edited';
    exception when insufficient_privilege then null; end;
    begin
      perform public.delete_regulatory_text(safety_text,'safety','After review '||role_name,'https://example.invalid/safety');
      raise exception 'Hidden category deletion allowed';
    exception when insufficient_privilege then null; end;
    begin
      insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(safety_text,false,'','https://example.invalid/safety');
      raise exception 'Hidden category review allowed';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    update public.role_module_permissions set is_visible=true where role_key=role_name and module_key='regulatorySafety';
    update public.role_module_permissions set is_visible=false where role_key=role_name and module_key='regulatoryLibrary';
    execute 'set local role authenticated';
    assert not exists(select 1 from public.regulatory_texts), 'Hidden parent still exposes category references';
    assert not exists(select 1 from public.regulatory_reviews), 'Hidden parent still exposes review history';
    assert not exists(select 1 from storage.objects where bucket_id=bucket), 'Hidden parent still exposes attachments';
    assert not exists(select 1 from public.regulatory_favorites), 'Hidden parent still exposes favorites';
    begin
      perform public.set_regulatory_favorite(transport_text,true);
      raise exception 'Hidden parent favorite allowed';
    exception when insufficient_privilege then null; end;
    begin
      perform public.delete_regulatory_text(transport_text,'transport','Transport fixture','https://example.invalid/transport');
      raise exception 'Hidden parent deletion allowed';
    exception when insufficient_privilege then null; end;
    execute 'reset role';
    update public.role_module_permissions set is_visible=true where role_key=role_name and module_key='regulatoryLibrary';
  end loop;
  assert (select count(*)=10 from public.regulatory_favorites where text_id in (safety_text,transport_text)), 'Shared links do not retain all five independent accounts’ favorites';
  assert not has_table_privilege('authenticated','public.regulatory_favorites','UPDATE'), 'Favorite owner can be changed';
  -- Navigation accumulates visible modules across the account's roles in one company.
  actor:='d2140000-0000-4000-8000-000000000006'::uuid;
  insert into auth.users(id,email) values(actor,'regulatory-multiple-roles@example.invalid');
  insert into public.profiles(id,email,display_name,active_company_id) values(actor,'regulatory-multiple-roles@example.invalid','Regulatory multiple roles',company);
  insert into public.company_memberships(company_id,user_id,active) values(company,actor,true) on conflict(company_id,user_id) do update set active=true;
  insert into public.user_roles(user_id,company_id,role_key) values(actor,company,'admin'),(actor,company,'marin');
  update public.role_module_permissions set is_visible=(role_key='admin') where role_key in ('admin','marin') and module_key='regulatoryLibrary';
  update public.role_module_permissions set is_visible=(role_key='marin') where role_key in ('admin','marin') and module_key='regulatorySafety';
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  assert public.regulatory_library_has_access('safety'), 'Parent and category grants do not accumulate across company roles';
  assert public.regulatory_library_has_access('safety',true), 'Manager role does not accumulate with visible company module grants';
  assert public.set_regulatory_favorite(safety_text,true), 'Cannot favorite with cumulative module grants';
  insert into public.regulatory_reviews(text_id,has_updates,updates,url_snapshot) values(safety_text,false,'','https://example.invalid/safety');
  execute 'reset role';
  update public.role_module_permissions set is_visible=false where role_key='marin' and module_key='regulatorySafety';
  execute 'set local role authenticated';
  assert not public.regulatory_library_has_access('safety'), 'Multi-role account reads a category with no visible grant';
  execute 'reset role';
  update public.role_module_permissions set is_visible=true where role_key='marin' and module_key in ('regulatoryLibrary','regulatorySafety');
  delete from public.user_roles where user_id=actor and company_id=company and role_key='admin';
  insert into public.company_memberships(company_id,user_id,active) values(foreign_company,actor,true);
  insert into public.user_roles(user_id,company_id,role_key) values(actor,foreign_company,'admin');
  execute 'set local role authenticated';
  assert public.regulatory_library_has_access('safety'), 'Multi-role reader lost visible local category';
  assert not public.regulatory_library_has_access('safety',true), 'Foreign-company manager role grants local management';
  begin
    perform public.delete_regulatory_text(transport_text,'transport','Transport fixture','https://example.invalid/transport');
    raise exception 'Foreign-company administrator role grants local deletion';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  update public.company_memberships set active=false where company_id=company and user_id=actor;
  execute 'set local role authenticated';
  assert not public.regulatory_library_has_access('safety'), 'Inactive membership grants access';
  assert not exists(select 1 from public.regulatory_texts), 'Inactive member reads references';
  assert not exists(select 1 from storage.objects where bucket_id=bucket), 'Inactive member reads attachments';
  assert not exists(select 1 from public.regulatory_favorites), 'Inactive member reads favorites';
  begin
    perform public.set_regulatory_favorite(safety_text,true);
    raise exception 'Inactive member can favorite a link';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  -- The second company has only one reference, a primary transport link.
  update public.profiles set active_company_id=foreign_company where id=actor;
  execute 'set local role authenticated';
  assert not exists(select 1 from public.regulatory_favorites), 'Preferences leaked across active companies';
  assert not exists(select 1 from storage.objects where bucket_id=bucket and name in (first_path,current_path)), 'Foreign company reads attachments';
  assert public.set_regulatory_favorite(foreign_text,true), 'Cannot favorite a primary transport link';
  assert public.delete_regulatory_text(foreign_text,'transport','Foreign fixture','https://example.invalid/foreign'), 'Admin cannot delete the last primary transport link';
  assert not exists(select 1 from public.regulatory_texts where id=foreign_text), 'Primary still visible';
  insert into public.regulatory_texts(category,title,url,is_primary) values('transport','Replacement','https://example.invalid/replacement',true);
  execute 'reset role';
  execute 'set local role anon';
  assert not exists(select 1 from storage.objects where bucket_id=bucket), 'Anonymous attachment access';
  begin
    perform public.set_regulatory_favorite(transport_text,true);
    raise exception 'Anonymous favorite allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.regulatory_favorites;
    raise exception 'Anonymous favorite access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_regulatory_text(transport_text,'transport','Transport fixture','https://example.invalid/transport');
    raise exception 'Anonymous deletion allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.regulatory_texts;
    raise exception 'Anonymous reference access';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.regulatory_reviews;
    raise exception 'Anonymous review access';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
end $test$;
select 'PASS: optional sources and private attachments; private favorites for all five roles; real Admin/Direction/Armement management and Marin/Capitaine shared read-only; admin-only link removal in both categories; retained reviews; cumulative company roles; category/parent visibility; tenant isolation; immutable server-stamped reviews; stale-source rejection and fresh-source validation; HTTPS guards' as result;
rollback;
