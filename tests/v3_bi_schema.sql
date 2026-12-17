
-- Extra schema for real reorder_guidance; no real user data or service calls.
ALTER TABLE kos ADD COLUMN business_type text DEFAULT 'retail';
ALTER TABLE products ADD COLUMN lead_days integer;
ALTER TABLE purchases ADD COLUMN expected_date date, ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE contacts ADD COLUMN kos_id uuid, ADD COLUMN kind text, ADD COLUMN archived_at timestamptz;
CREATE TABLE supplier_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),kos_id uuid,product_id uuid,contact_id uuid,unit text,price numeric,lead_days int,moq numeric,preferred boolean);
CREATE FUNCTION module_on(uuid,text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
-- Current actor from previous RLS checks is reset before the BI call.
SELECT set_config('request.jwt.claims',json_build_object('sub',sid(2),'role','authenticated')::text,true);
