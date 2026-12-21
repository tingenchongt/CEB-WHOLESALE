-- Run as postgres in the CEB SQL editor. All fictional fixtures roll back.
begin;
insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data)
values ('d74db55d-7687-4932-9cff-bff86779dca1', 'ceb-check@example.invalid', now(), '{}'),
       ('d74db55d-7687-4932-9cff-bff86779dca2', 'ceb-outsider@example.invalid', now(), '{"role":"admin"}');
insert into ceb_private.staff_access(email, role) values ('ceb-check@example.invalid', 'admin');
select set_config('request.jwt.claim.sub', 'd74db55d-7687-4932-9cff-bff86779dca1', true);
set local role authenticated;
do $$
declare p text; a public.inventory_units; b public.inventory_units; n integer;
begin
  if public.ceb_access() is distinct from 'admin' then raise exception 'Admin denied'; end if;
  select id into strict p from public.products order by id limit 1;
  a := public.ceb_receive_unit('71645279-59a6-4948-8500-c55146886e71', p, '000CEB-CHECK-71645279', 'Test warehouse');
  b := public.ceb_receive_unit('71645279-59a6-4948-8500-c55146886e71', p, '000CEB-CHECK-71645279', 'Test warehouse');
  if a.id <> b.id or a.serial_number <> '000CEB-CHECK-71645279' then raise exception 'Retry/leading zero failure'; end if;
  select count(*) into n from public.inventory_unit_events where unit_id=a.id and actor_reference=auth.uid()::text;
  if n<>1 then raise exception 'Audit count failure'; end if;
  begin
    perform public.ceb_receive_unit('71645279-59a6-4948-8500-c55146886e71', p, 'CHANGED', 'Test warehouse');
    raise exception 'Changed payload accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.ceb_receive_unit(gen_random_uuid(), p, ' 000ceb-check-71645279 ', 'Test warehouse');
    raise exception 'Duplicate serial accepted';
  exception when unique_violation then null; end;
  begin
    perform public.ceb_receive_unit(gen_random_uuid(), 'nonexistent-ceb-product', '000CEB-MISSING', 'Test warehouse');
    raise exception 'Missing product accepted';
  exception when foreign_key_violation then null; end;
  begin
    update public.inventory_units set status='sold' where id=a.id;
    raise exception 'Direct unit mutation accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.quote_requests;
    raise exception 'Customer inquiry access granted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update ceb_private.staff_access set role='viewer' where email='ceb-check@example.invalid';
set local role authenticated;
do $$
begin
  if public.ceb_access() is distinct from 'viewer' then raise exception 'Viewer role failure'; end if;
  begin
    perform public.ceb_receive_unit(gen_random_uuid(), (select id from public.products limit 1), '000VIEWER', 'Test');
    raise exception 'Viewer wrote inventory';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update ceb_private.staff_access set active=false where email='ceb-check@example.invalid';
set local role authenticated;
do $$ begin
  if public.ceb_access() is not null or exists(select 1 from public.products) then raise exception 'Revocation failure'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', 'd74db55d-7687-4932-9cff-bff86779dca2', true);
set local role authenticated;
do $$ begin
  if public.ceb_access() is not null or exists(select 1 from public.inventory_units) then raise exception 'Outsider metadata escalation'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
  begin
    perform 1 from public.inventory_units;
    raise exception 'Anonymous serial access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.ceb_access();
    raise exception 'Anonymous function access';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
select 'CEB access, receiving, duplicate, retry, audit and revocation checks passed; fixtures rolled back' as result;
