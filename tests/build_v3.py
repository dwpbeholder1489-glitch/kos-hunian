from pathlib import Path
f=Path('tests/v2_fixture.sql').read_text()
v=Path('tests/v2_procedure.sql').read_text()
# V3 fixture timezone aligns dates with the test business timezone. Production V3 keeps UTC for fingerprints.
f=f.replace('BEGIN;\nCREATE SCHEMA auth;', "BEGIN;\nSET LOCAL TIME ZONE 'Asia/Jakarta';\nCREATE SCHEMA auth;",1)
# Adapt actual V3 predicates to synthetic identifiers and sums; retain the existing V2 body.
v=v.replace("AND closed_at IS NULL AND setup_status='active') THEN", "AND closed_at IS NULL AND suspended_at IS NULL AND setup_status='active') OR NOT public.member_can(k,'team') THEN",1)
v=v.replace(" FOR r IN SELECT * FROM b2_open ORDER BY id LOOP", " IF (SELECT count(*) FROM b2_open)<>15 OR (SELECT sum(master-coalesce(branch_old,0)) FROM b2_open)<>1050 OR (SELECT sum(round((master-coalesce(branch_old,0))*unit_cost,2)) FROM b2_open)<>105000 OR (SELECT count(*) FROM b2_note)<>7 OR (SELECT sum(round(base_qty*unit_cost,2)) FROM b2_note)<>3500 THEN RAISE EXCEPTION 'Manifest A/D tidak sesuai'; END IF;\n FOR r IN SELECT * FROM b2_open ORDER BY id LOOP",1)
# Existing V2 negative tests intentionally manipulate rows and restore them, so check V3 baseline immediately before the successful apply, not on deliberate failure calls.
v=v.replace("SELECT pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY') AS v2_result;", "SELECT pg_temp.assert_v3_fingerprints();\nSELECT pg_temp.prasara_b2_apply('APPROVED_B2_STAGING_ONLY') AS v3_result;",1)
# V3.2: existing prior corrections have already posted before the maintenance baseline.
# Keep original V2 43-entry cases unchanged; this generated run must add only 41.
f=f.replace("WHERE l.kos_id=sid(1) AND s.kos_id=l.kos_id AND p.kos_id=l.kos_id AND s.status='selesai' AND(t.id IS NOT NULL OR(l.cost=0 AND p.cost>0));", "WHERE l.kos_id=sid(1) AND s.kos_id=l.kos_id AND p.kos_id=l.kos_id AND s.status='selesai' AND l.id IN (SELECT sid(600+i) FROM generate_series(1,58)i) AND(t.id IS NOT NULL OR(l.cost=0 AND p.cost>0));",1)
assert "l.id IN (SELECT sid(600+i)" in f
f += """\nDO $$BEGIN
 IF acct_sync(sid(1))<>2 THEN RAISE EXCEPTION 'Expected two prior correction journals'; END IF;
 IF acct_sync(sid(1))<>0 THEN RAISE EXCEPTION 'Prior corrections not fully posted'; END IF;
END$$;
DELETE FROM b2_journal_expected WHERE st='stock_move';
DELETE FROM b2_initial_journal;
SELECT 'PASS V3.2 two prior correction journals already posted; remaining manifest excludes them' AS test;
"""
assert "sync_n<>43" in v and "<>43 THEN RAISE EXCEPTION 'V2 journal count mismatch'" in v
v=v.replace("sync_n<>43","sync_n<>41",1).replace("<>43 THEN RAISE EXCEPTION 'V2 journal count mismatch'","<>41 THEN RAISE EXCEPTION 'V3.2 journal count mismatch'",1)
assert v.rstrip().endswith('ROLLBACK;')
v=v.rstrip()[:-len('ROLLBACK;')]
# The historical V2 section intentionally reproduces the pre-fix issue. Apply new BI functions after that evidence, then verify regression and commit only in the disposable DB for dump/restore.
print(f)
print(Path('tests/v3_controls.sql').read_text())
print(v)
print(Path('tests/v3_bi_schema.sql').read_text())
print(Path('tests/bi_date_patch.sql').read_text())
print(Path('tests/v3_bi_assert.sql').read_text())
print(Path('tests/v3_recap_assert.sql').read_text())
print("COMMIT;")
