# B2 smoke acceptance criteria

- Python model: five tests pass.
- PostgreSQL 17: synthetic branch and ledger quantity reconcile; payments stay constant; HPP corrections are not double-counted.
- Synthetic journal count and balances match; duplicate apply is rejected; injected failure rolls back; opening-note deletion is blocked.
- No production DB connection, no deployment, no secrets, no artifacts or caches.

This is not a production integration test. Never merge this test-only branch into main. Full-schema tests and owner approval are required before applying any production correction.
