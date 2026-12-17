#!/usr/bin/env bash
set -euo pipefail
name="$1"
export LC_ALL=C
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
python3 tests/build_v3.py > "$tmp/v3.sql"
docker exec -i -e PGAPPNAME=prasara_b2_disposable "$name" psql -X -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_test -v historical=1 < "$tmp/v3.sql"
# Restore exercise uses only the synthetic DB and local socket inside the isolated container.
docker exec "$name" pg_dump -U synthetic -Fc -d prasara_b2_test > "$tmp/synthetic.dump"
test -s "$tmp/synthetic.dump"
sha256sum "$tmp/synthetic.dump" > "$tmp/SHA256SUMS"
sha256sum -c "$tmp/SHA256SUMS"
docker exec "$name" createdb -U synthetic prasara_b2_restore
docker exec -i "$name" pg_restore -U synthetic -d prasara_b2_restore --single-transaction --exit-on-error < "$tmp/synthetic.dump"
for db in prasara_b2_test prasara_b2_restore; do
 docker exec -i "$name" psql -XqAt -v ON_ERROR_STOP=1 -U synthetic -d "$db" <<'SQL' > "$tmp/$db.txt"
SET TIME ZONE 'UTC';
SELECT 'products',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM products t;
SELECT 'sales',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM sales t;
SELECT 'sale_lines',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM sale_lines t;
SELECT 'purchases',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM purchases t;
SELECT 'purchase_lines',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM purchase_lines t;
SELECT 'stock_moves',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM stock_moves t;
SELECT 'stock_levels',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY product_id,branch_id)) FROM stock_levels t;
SELECT 'acct_entries',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM acct_entries t;
SELECT 'acct_lines',count(*),md5(string_agg(to_jsonb(t)::text,E'\n' ORDER BY id)) FROM acct_lines t;
SELECT 'guard',count(*) FROM pg_trigger WHERE tgname LIKE 'prasara_b2_opening_%' AND NOT tgisinternal;
SQL
done
cmp "$tmp/prasara_b2_test.txt" "$tmp/prasara_b2_restore.txt"
docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_restore <<'SQL'
BEGIN;
SELECT set_config('request.jwt.claims',json_build_object('sub',sid(2),'role','authenticated')::text,true);
DO $$DECLARE v jsonb; BEGIN
 v:=inventory_valuation(sid(1),NULL);
 IF (v->>'selisih')::numeric<>0 THEN RAISE EXCEPTION 'restored ledger mismatch'; END IF;
 IF (SELECT count(*) FROM config_history WHERE action='audit_b2_20261217')<>1 THEN RAISE EXCEPTION 'restored audit marker missing'; END IF;
END$$;
ROLLBACK;
SQL
echo 'PASS synthetic pg_dump / pg_restore: nine table fingerprints, guards and valuation match; no artifacts retained'
