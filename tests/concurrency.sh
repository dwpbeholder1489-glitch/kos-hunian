#!/usr/bin/env bash
set -euo pipefail
name="$1"
sql(){ docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U synthetic -d prasara_b2_test "$@"; }
test "$(sql -Atc "select current_database()")" = prasara_b2_test
sql -c "create table b2_lock_test(id int primary key, qty int); insert into b2_lock_test values(1,100);"
log=$(mktemp)
trap 'rm -f "$log"' EXIT
# Session A emulates correction maintenance lock; B emulates an ordinary cashier writer.
sql >"$log" 2>&1 <<'SQL' &
BEGIN;
LOCK TABLE b2_lock_test IN SHARE ROW EXCLUSIVE MODE NOWAIT;
\echo LOCK_ACQUIRED
SELECT pg_sleep(3);
ROLLBACK;
SQL
pid=$!
for i in $(seq 1 50); do grep -q LOCK_ACQUIRED "$log" && break; sleep 0.1; done
grep -q LOCK_ACQUIRED "$log"
if sql -c "set lock_timeout='500ms'; update b2_lock_test set qty=99 where id=1;" >"$log.writer" 2>&1; then
  wait "$pid"; echo "writer unexpectedly passed"; exit 1
fi
grep -q "lock timeout" "$log.writer"
wait "$pid"
test "$(sql -Atc "select qty from b2_lock_test where id=1")" = 100
# Session A ordinary writer holds row-exclusive table lock; B must fail fast rather than start B2.
: >"$log"
sql >"$log" 2>&1 <<'SQL' &
BEGIN;
UPDATE b2_lock_test SET qty=98 WHERE id=1;
\echo LOCK_ACQUIRED
SELECT pg_sleep(3);
ROLLBACK;
SQL
pid=$!
for i in $(seq 1 50); do grep -q LOCK_ACQUIRED "$log" && break; sleep 0.1; done
grep -q LOCK_ACQUIRED "$log"
if sql -c "begin; lock table b2_lock_test in share row exclusive mode nowait; rollback;" >"$log.writer" 2>&1; then
  wait "$pid"; echo "correction unexpectedly acquired lock"; exit 1
fi
grep -q "could not obtain lock" "$log.writer"
wait "$pid"
test "$(sql -Atc "select qty from b2_lock_test where id=1")" = 100
sql -c "drop table b2_lock_test;"
rm -f "$log.writer"
echo 'PASS two sessions: correction rejects active writer; writer blocked during correction; rollback leaves row intact'
