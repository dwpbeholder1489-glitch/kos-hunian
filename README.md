# PRASARA B2 isolated testing
Dedicated test-only branch. DO NOT MERGE into main. This tree intentionally excludes application code and other workflows.
Derived from PRASARA Staging Kit B2, synthetic fixtures only. No production connections, actual records, credentials or deployments.
The push trigger is restricted to testing/b2-isolated because workflow_dispatch alone requires a workflow on the default branch. Automatic deployment is disabled in vercel.json.
Standard Ubuntu runner executes Python tests and a disposable PostgreSQL 17 container with no external network. The Docker credential is synthetic and local only. No artifacts, caches or paid runner. No Supabase migration or deployment.
Run locally: bash run_local.sh (requires Docker and Python 3).
Smoke tests validate the model only. They do not establish that the real PRASARA schema, RLS, RPCs or triggers are production-ready. Full integration tests must be performed before approval of any production changes.
