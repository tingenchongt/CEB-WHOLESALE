ALTER TABLE inventory_units ADD COLUMN IF NOT EXISTS entered_model TEXT;
ALTER TABLE inventory_units ADD COLUMN IF NOT EXISTS entered_brand TEXT;
ALTER TABLE inventory_units ADD COLUMN IF NOT EXISTS entered_sku TEXT;
ALTER TABLE inventory_units ADD COLUMN IF NOT EXISTS entered_upc TEXT;

DO $stockflow$
BEGIN
  -- These functions exist only where the StockFlow sync is installed.
  IF to_regclass('ceb_private.stockflow_serial_sync') IS NULL THEN
    RETURN;
  END IF;
  EXECUTE $push$
CREATE OR REPLACE FUNCTION ceb_private.push_website_serial()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  config ceb_private.stockflow_serial_sync%rowtype;
  listing record;
  payload jsonb;
begin
  select * into config from ceb_private.stockflow_serial_sync where id = 1;
  if not found then
    return coalesce(new, old);
  end if;

  if tg_op = 'DELETE' then
    payload := jsonb_build_object(
      'sync_secret', config.sync_secret,
      'sync_action', 'delete',
      'unit_id', old.id
    );
  else
    select p.name, p.model, p.brand, p.id
      into listing
    from public.products p
    where p.id = new.product_id;
    payload := jsonb_build_object(
      'sync_secret', config.sync_secret,
      'sync_action', 'upsert',
      'unit_id', new.id,
      'serial_number', new.serial_number,
      'unit_status', new.status,
      'unit_model', coalesce(listing.model, new.entered_model),
      'unit_brand', coalesce(listing.brand, new.entered_brand),
      'product_name', listing.name,
      'product_id', new.product_id,
      'scanner_name', new.scanner,
      'vendor_name', new.supplier_reference,
      'scanned_at', coalesce(new.received_at, new.created_at),
      'updated_at', new.updated_at
    );
  end if;

  perform net.http_post(
    url := config.endpoint,
    body := payload,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', config.api_key,
      'Authorization', 'Bearer ' || config.api_key
    ),
    timeout_milliseconds := 8000
  );
  return coalesce(new, old);
end;
$function$
$push$;
  EXECUTE $receive$
CREATE OR REPLACE FUNCTION public.receive_stockflow_serial(sync_secret text, serial_number text, listing_upc text DEFAULT NULL::text, listing_sku text DEFAULT NULL::text, listing_model text DEFAULT NULL::text, listing_brand text DEFAULT NULL::text, scanner_name text DEFAULT NULL::text, vendor_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  expected text;
  clean_serial text := nullif(trim(serial_number), '');
  clean_upc text := nullif(trim(listing_upc), '');
  clean_sku text := nullif(trim(listing_sku), '');
  clean_model text := nullif(trim(listing_model), '');
  clean_brand text := nullif(trim(listing_brand), '');
  clean_scanner text := left(coalesce(nullif(trim(scanner_name), ''), 'StockFlow'), 80);
  clean_vendor text := nullif(trim(vendor_name), '');
  match_id text;
  match_count integer;
  unit_id text;
  stamp text := to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  listing record;
begin
  select config.sync_secret into expected
  from ceb_private.stockflow_serial_sync as config
  where config.id = 1;
  if expected is null or sync_secret is null or sync_secret <> expected then
    raise exception 'Serial sync is not authorized' using errcode = '42501';
  end if;
  if clean_serial is null or char_length(clean_serial) > 200 then
    raise exception 'Enter the serial number.' using errcode = '22023';
  end if;
  if coalesce(char_length(clean_upc), 0) > 80
     or coalesce(char_length(clean_sku), 0) > 80
     or coalesce(char_length(clean_model), 0) > 80
     or coalesce(char_length(clean_brand), 0) > 80
     or coalesce(char_length(clean_vendor), 0) > 120 then
    raise exception 'Invalid serial scan' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.inventory_units as units
    where units.serial_key = upper(clean_serial)
  ) then
    raise exception 'That serial number is already recorded.' using errcode = '23505';
  end if;

  if clean_upc is not null then
    select count(*), min(products.id) into match_count, match_id
    from public.products
    where products.upc = clean_upc;
    if match_count > 1 then
      raise exception 'More than one listing uses that UPC. Enter a more specific listing.' using errcode = '22023';
    end if;
  end if;
  if match_id is null and clean_sku is not null then
    select count(*), min(products.id) into match_count, match_id
    from public.products
    where products.sku = clean_sku;
    if match_count > 1 then
      raise exception 'More than one listing uses that SKU. Enter a more specific listing.' using errcode = '22023';
    end if;
  end if;
  if match_id is null and clean_model is not null then
    select count(*), min(products.id) into match_count, match_id
    from public.products
    where products.upc = clean_model or products.sku = clean_model or products.model = clean_model;
    if match_count > 1 and clean_brand is not null then
      select count(*), min(products.id) into match_count, match_id
      from public.products
      where (products.upc = clean_model or products.sku = clean_model or products.model = clean_model)
        and products.brand = clean_brand;
    end if;
    if match_count > 1 then
      raise exception 'More than one listing uses that model. Enter a more specific listing.' using errcode = '22023';
    end if;
  end if;
  if match_id is null and coalesce(clean_model, clean_sku, clean_upc) is null then
    raise exception 'Enter a model, part number, SKU, or UPC.' using errcode = '22023';
  end if;

  unit_id := pg_catalog.gen_random_uuid()::text;
  insert into public.inventory_units (
    id, product_id, serial_number, status, supplier_reference, scanner, received_at, created_at, updated_at,
    entered_model, entered_brand, entered_sku, entered_upc
  ) values (
    unit_id, match_id, clean_serial, 'available', clean_vendor, clean_scanner, stamp, stamp, stamp,
    case when match_id is null then clean_model end,
    case when match_id is null then clean_brand end,
    case when match_id is null then clean_sku end,
    case when match_id is null then clean_upc end
  );
  insert into public.inventory_unit_events (
    id, unit_id, event_type, previous_status, new_status, actor_reference, notes, created_at
  ) values (
    pg_catalog.gen_random_uuid()::text, unit_id, 'receive', null, 'available', clean_scanner, 'Received from StockFlow', stamp
  );

  select products.name, products.model, products.brand, products.id
    into listing
  from public.products
  where products.id = match_id;

  return jsonb_build_object(
    'id', unit_id,
    'serial', clean_serial,
    'status', 'available',
    'model', coalesce(listing.model, clean_model),
    'brand', coalesce(listing.brand, clean_brand),
    'product_name', listing.name,
    'product_id', match_id,
    'scanner_name', clean_scanner,
    'vendor', clean_vendor,
    'scanned_at', stamp
  );
end;
$function$
$receive$;
END
$stockflow$;
