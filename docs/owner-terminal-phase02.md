# Owner Terminal · Phase 02 Personal Command Center

Phase 01 shell, navigation, grants and login are reused. Select one accessible business, then check Ringkasan or Monitor. All Businesses and Personal Finance intentionally have no financial totals in Phase 02. Use Atur dashboard to select and order widgets and choose default chart options. Preferences share the existing private owner-only row without modifying its Phase 01 settings.

- Financial cards use posted PRASARA finance ledger. Assets/liabilities are closing book balances; equity is assets minus liabilities only when consistent with posted equity. Unknown accounts or balances are not replaced with zero. Missing product cost suppresses profit for the affected period. All values are source currency IDR; display preference does not convert amounts.
- Chart uses WIB posting dates, not intraday timestamps. Ranges: current accounting day for 1D, last 7/30/90/365 completed WIB dates, or annual buckets across all recorded history; 1D does not compare a partial day against a full prior day. Null gaps break the chart. ALL keeps cards on the explicitly labeled latest 365 days. Transaction volume counts unique transaction-backed posted references, not all POS activity.
- Retail daily pulse and property/service indicators use the matching existing industry sources, not generic retail KPIs. Daily movers compare two completed WIB days and do not infer growth from an unrecorded day. Some metrics (e.g. rent revenue by itself) are shown unavailable unless a verified separate source exists.
- Activity uses tenant/area authorization, a 14-day window, capped events and stable IDs. No contact details, event actors or raw summaries. Last synchronization and cached data are shown; dashboard refreshes when active or focused, not by creating journal entries.
- Data are cached only in page memory per owner, tenant and query. Sign-out/account changes and denied requests discard private cache. Authorization remains server-side for every private read/write; other users' UX and existing transactions are unchanged.

## Verification

CI exercises PostgreSQL grant and tenant denials, preference separation, money/quantity masking, six-menu access performance and chart filtering in Chromium. Physical-iPhone timing and real network SLOs are not asserted from Chromium. Apply only the additive Phase 02 migration and retain the existing Phase 01 owner grant when promoting this branch.

Ringkasan menempatkan indikator utama di atas, dan sumber/periode pada lembar detail. Nilai, bentuk deret finansial, serta tooltip hanya muncul ketika privasi dibuka secara eksplisit; data yang kosong tetap kosong. Ilustrasi header tidak merepresentasikan angka bisnis.
