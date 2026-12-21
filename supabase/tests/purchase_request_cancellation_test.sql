begin;
select plan(19);

insert into public.companies (code, name, active)
values ('cancel-purchase', 'Cancel purchase test', true),
       ('cancel-other', 'Another company', true);

insert into auth.users (id, email)
values ('7c010000-0000-0000-0000-000000000001', 'cancel-marin@example.invalid'),
       ('7c010000-0000-0000-0000-000000000002', 'cancel-capitaine@example.invalid'),
       ('7c010000-0000-0000-0000-000000000003', 'cancel-admin@example.invalid'),
       ('7c010000-0000-0000-0000-000000000004', 'cancel-direction@example.invalid'),
       ('7c010000-0000-0000-0000-000000000005', 'cancel-armement@example.invalid');
insert into public.profiles (id, email, display_name, active_company_id)
select u.id, u.email, split_part(u.email, '@', 1), c.id
from auth.users u cross join public.companies c
where c.code = 'cancel-purchase' and u.id between
  '7c010000-0000-0000-0000-000000000001' and '7c010000-0000-0000-0000-000000000005';
insert into public.user_roles (user_id, company_id, role_key)
select p.id, p.active_company_id, split_part(p.display_name, '-', 2)
from public.profiles p where p.id between
  '7c010000-0000-0000-0000-000000000001' and '7c010000-0000-0000-0000-000000000005';

insert into public.purchase_requests (id, company_id, title, source_label, status, approval_status, ordered_on, received_on)
overriding system value
select f.id, c.id, 'Test ' || f.id, 'sharepoint', f.status, f.approval, f.ordered_on, f.received_on
from (values
  (-725001, 'À traiter', 'En attente', null, null),
  (-725002, 'À traiter', 'Demande acceptée', null, null),
  (-725003, 'À traiter', 'Demande refusée', null, null),
  (-725004, 'En commande', 'Demande acceptée', current_date, null),
  (-725005, 'À réception', 'Demande acceptée', current_date, null),
  (-725006, 'Traitée', 'Demande acceptée', current_date - 1, current_date),
  (-725007, 'À traiter', 'Complément demandé', null, null),
  (-725008, 'À traiter', 'En attente', null, null)
) f(id, status, approval, ordered_on, received_on)
join public.companies c on c.code = case when f.id = -725008 then 'cancel-other' else 'cancel-purchase' end;

set local role authenticated;
select set_config('request.jwt.claim.sub', '7c010000-0000-0000-0000-000000000001', true);
select throws_ok($$select public.purchase_request_transition(-725001, 'cancel')$$,
  '42501', null, 'Marin cannot cancel');
select set_config('request.jwt.claim.sub', '7c010000-0000-0000-0000-000000000002', true);
select throws_ok($$select public.purchase_request_transition(-725001, 'cancel')$$,
  '42501', null, 'Capitaine cannot cancel');
select set_config('request.jwt.claim.sub', '7c010000-0000-0000-0000-000000000003', true);
select throws_ok($$select public.purchase_request_transition(-725008, 'cancel')$$,
  'P0002', null, 'Administrator cannot cancel in another company');
select throws_ok($$select public.purchase_request_transition(-725001, 'cancel', repeat('x', 4001))$$,
  '22023', null, 'Reason limit is checked on the server');
select lives_ok($$select public.purchase_request_transition(-725001, 'cancel')$$, 'Administrator can cancel before approval');
select lives_ok($$select public.purchase_request_transition(-725002, 'cancel')$$, 'Administrator can cancel after approval');
select set_config('request.jwt.claim.sub', '7c010000-0000-0000-0000-000000000004', true);
select lives_ok($$select public.purchase_request_transition(-725003, 'cancel')$$, 'Direction can cancel after refusal');
select lives_ok($$select public.purchase_request_transition(-725004, 'cancel')$$, 'Direction can cancel an order');
select set_config('request.jwt.claim.sub', '7c010000-0000-0000-0000-000000000005', true);
select lives_ok($$select public.purchase_request_transition(-725005, 'cancel')$$, 'Armement can cancel during delivery');
select lives_ok($$select public.purchase_request_transition(-725006, 'cancel', '  Doublon  ', current_date - 10)$$,
  'Armement can cancel after receipt');
select lives_ok($$select public.purchase_request_transition(-725007, 'cancel')$$, 'Armement can cancel pending information');
select is((select count(*) from public.purchase_requests where id between -725007 and -725001 and status = 'Annulée'),
  7::bigint, 'Cancellation persists at every stage');
select ok((select approval_status = 'Demande acceptée' and ordered_on = current_date - 1 and received_on = current_date
  from public.purchase_requests where id = -725006), 'Cancellation preserves approval, order and receipt');
select ok((select actor_user_id = '7c010000-0000-0000-0000-000000000005' and actor_name = 'cancel-armement'
  and comment = 'Doublon' and effective_on = current_date and status_label = 'Annulée'
  from public.purchase_request_events where purchase_request_id = -725006 and event_type = 'cancelled'),
  'Event records the authenticated actor, optional reason and actual cancellation date');
select throws_ok($$select public.purchase_request_transition(-725006, 'cancel')$$,
  '55000', null, 'No duplicate cancellation');
select throws_ok($$select public.purchase_request_transition(-725001, 'approve')$$,
  '55000', null, 'Cancellation blocks late approval');
select throws_ok($$select public.purchase_request_transition(-725005, 'mark_received')$$,
  '55000', null, 'Cancellation blocks late receipt');
select is((select count(*) from public.purchase_request_events
  where purchase_request_id between -725007 and -725001 and event_type = 'cancelled'),
  7::bigint, 'Exactly one event per cancellation');
reset role;
update public.company_memberships set active = false where user_id = '7c010000-0000-0000-0000-000000000005';
set local role authenticated;
select throws_ok($$select public.purchase_request_transition(-725001, 'cancel')$$,
  'P0002', null, 'Inactive Armement loses access');
select * from finish();
rollback;
