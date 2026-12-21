-- Apply to the existing CEB project through Supabase migrations, not the website's
-- simple migrations/ runner. This preserves the existing catalog and quantities.
create schema if not exists ceb_private;
revoke all on schema ceb_private from public, anon, authenticated;
grant usage on schema ceb_private to authenticated;

create table ceb_private.staff_access (
  email text primary key check (email = lower(trim(email))),
  role text not null check (role in ('admin', 'operator', 'viewer')),
  active boolean not null default true
);
alter table ceb_private.staff_access enable row level security;
revoke all on ceb_private.staff_access from public, anon, authenticated;

create table ceb_private.receive_requests (
  request_id uuid primary key,
  actor_id uuid not null references auth.users(id),
  payload jsonb not null,
  unit_id text not null references public.inventory_units(id),
  created_at timestamptz not null default now()
);
alter table ceb_private.receive_requests enable row level security;
revoke all on ceb_private.receive_requests from public, anon, authenticated;

create function ceb_private.staff_role() returns text
language sql stable security definer set search_path = '' as $$
  select s.role from ceb_private.staff_access s
  join auth.users u on lower(u.email) = s.email
  where u.id = auth.uid() and u.email_confirmed_at is not null
    and not coalesce(u.is_anonymous, false) and s.active
    and (u.banned_until is null or u.banned_until <= now())
$$;
revoke all on function ceb_private.staff_role() from public, anon, authenticated;
grant execute on function ceb_private.staff_role() to authenticated;

create function public.ceb_access() returns text
language sql stable security invoker set search_path = '' as $$
  select ceb_private.staff_role()
$$;
revoke all on function public.ceb_access() from public, anon, authenticated;
grant execute on function public.ceb_access() to authenticated;

grant select on public.products, public.inventory_units, public.inventory_unit_events to authenticated;
create policy ceb_staff_read on public.products for select to authenticated
  using ((select ceb_private.staff_role()) is not null);
create policy ceb_staff_read on public.inventory_units for select to authenticated
  using ((select ceb_private.staff_role()) is not null);
create policy ceb_staff_read on public.inventory_unit_events for select to authenticated
  using ((select ceb_private.staff_role()) is not null);

create function ceb_private.receive_unit(
  request_id uuid, product_id text, serial_number text, warehouse text
) returns public.inventory_units
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  body jsonb := jsonb_build_object('product_id', product_id,
    'serial_number', trim(serial_number), 'warehouse', nullif(trim(warehouse), ''));
  prior ceb_private.receive_requests;
  result public.inventory_units;
  stamp text := to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
begin
  if actor is null or coalesce(ceb_private.staff_role(), '') not in ('admin', 'operator') then
    raise exception 'CEB inventory access required' using errcode = '42501';
  end if;
  -- Hold the access row for the write so revocation cannot race this mutation.
  perform 1 from ceb_private.staff_access s join auth.users u on lower(u.email) = s.email
    where u.id = actor and s.active and s.role in ('admin', 'operator') for share of s;
  if not found then raise exception 'Access revoked' using errcode = '42501'; end if;
  if request_id is null or nullif(trim(product_id), '') is null
    or nullif(trim(serial_number), '') is null or length(serial_number) > 200
    or length(coalesce(warehouse, '')) > 120 then
    raise exception 'Invalid receiving fields' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(request_id::text, 0));
  select r.* into prior from ceb_private.receive_requests r where r.request_id = receive_unit.request_id;
  if found then
    if prior.actor_id <> actor or prior.payload <> body then
      raise exception 'Request ID reused with different fields' using errcode = '22023';
    end if;
    select u.* into strict result from public.inventory_units u where u.id = prior.unit_id;
    return result;
  end if;
  insert into public.inventory_units (
    id, product_id, serial_number, status, warehouse, received_at, created_at, updated_at
  ) values (gen_random_uuid()::text, product_id, trim(serial_number), 'available',
    nullif(trim(warehouse), ''), stamp, stamp, stamp) returning * into result;
  insert into public.inventory_unit_events (
    id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
  ) values (gen_random_uuid()::text, result.id, 'receive', null, 'available', actor::text,
    'Received through StockFlow CEB', stamp);
  insert into ceb_private.receive_requests (request_id, actor_id, payload, unit_id)
    values (request_id, actor, body, result.id);
  return result;
end
$$;
revoke all on function ceb_private.receive_unit(uuid, text, text, text) from public, anon, authenticated;
grant execute on function ceb_private.receive_unit(uuid, text, text, text) to authenticated;

create function public.ceb_receive_unit(
  request_id uuid, product_id text, serial_number text, warehouse text
) returns public.inventory_units
language sql volatile security invoker set search_path = '' as $$
  select ceb_private.receive_unit(request_id, product_id, serial_number, warehouse)
$$;
revoke all on function public.ceb_receive_unit(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ceb_receive_unit(uuid, text, text, text) to authenticated;

create index inventory_units_cursor on public.inventory_units (created_at desc, id desc);
notify pgrst, 'reload schema';
