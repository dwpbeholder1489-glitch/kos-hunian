#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 tests/test_model.py
name="prasara-b2-test-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$name" --network none -e POSTGRES_USER=synthetic -e POSTGRES_PASSWORD=disposable_test_only -e POSTGRES_DB=prasara_b2_test postgres:17 >/dev/null
for i in $(seq 1 60); do
  if docker exec "$name" pg_isready -U synthetic -d prasara_b2_test >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec -i -e PGAPPNAME=prasara_b2_disposable "$name" psql -X -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_test < tests/smoke.sql

# Integration on the same disposable PostgreSQL instance; smoke transaction rolled back.
docker exec -i -e PGAPPNAME=prasara_b2_disposable "$name" psql -X -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_test < tests/integration.sql

# V2 adaptation: fixture and procedure share a single disposable transaction.
cat tests/v2_fixture.sql tests/v2_procedure.sql | docker exec -i -e PGAPPNAME=prasara_b2_disposable "$name" psql -X -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_test -v historical=0
cat tests/v2_fixture.sql tests/v2_procedure.sql | docker exec -i -e PGAPPNAME=prasara_b2_disposable "$name" psql -X -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_test -v historical=1

bash tests/concurrency.sh "$name"

bash tests/v3_run.sh "$name"
