-- Baseline for a fresh CEB database after website migrations 001-010.
-- Already present on the existing ceb-wholesale project; do not replace its data.
create table if not exists public.inventory_units (
  id text primary key,
  product_id text not null references public.products(id),
  serial_number text not null check (length(trim(serial_number)) > 0),
  serial_key text generated always as (upper(trim(serial_number))) stored unique,
  status text not null default 'available' check (status in
    ('received','available','reserved','sold','returned','damaged','retired')),
  condition text, warehouse text, bin_location text, supplier_reference text,
  purchase_order_reference text, sales_order_reference text,
  cost_cents integer check (cost_cents >= 0),
  received_at text, created_at text not null, updated_at text not null
);
create index if not exists inventory_units_product_status on public.inventory_units(product_id,status);
create table if not exists public.inventory_unit_events (
  id text primary key,
  unit_id text not null references public.inventory_units(id),
  event_type text not null, previous_status text, new_status text,
  actor_reference text not null, notes text, created_at text not null
);
create index if not exists inventory_unit_events_unit on public.inventory_unit_events(unit_id,created_at);
alter table public.inventory_units enable row level security;
alter table public.inventory_unit_events enable row level security;
revoke all on public.inventory_units,public.inventory_unit_events from public,anon,authenticated;
