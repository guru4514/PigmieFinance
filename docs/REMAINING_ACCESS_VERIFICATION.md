# Reports, approvals and role navigation — 14 October 2026

Current report callers are reread and SHARE-locked in their tenant transaction. Efficiency/performance require current administrator, branch manager or accountant roles; branch comparison and export require current organization administrator. A role supplied by an earlier guard cannot preserve access after demotion. Current branch filters restrict rows, including legitimate collection contributors without a currently assigned customer.

Efficiency attributes saved schedules to the loan's current assigned agent, includes active/defaulted/closed nonwaived schedules, respects valid requested due-date bounds capped at the Indian business date, and rejects unsupported grouping rather than silently returning agent grouping. This is current-assignment reporting, not historical staff attribution or a cash-receipt measure. Performance excludes future-dated receipts. Branch comparison includes defaulted outstanding debt, counts overdue loans once with positive past-due unpaid amounts, and counts actual agents rather than every staff role. CSV export neutralizes formula prefixes after whitespace/BOM as well as leading control characters.

Approval review is independent: a submitter cannot approve or reject their own request. An organization needs another authorized reviewer; single-admin convenience does not bypass this rule. Review retains current-role checks, request/target locks and atomic effect/audit/status persistence. Request cancellation remains a separate product decision.

Navigation now matches retained API permissions: agents have no bulk-import button/route; branch managers can reach their scoped staff directory but cannot create/manage staff; accountant audit links are removed because audit access remains administrator-only. No server permission was expanded. Empty staff directories offer creation only to administrators.

## Threat review

1. Access: provider JWT/session/MFA guards precede APIs; current actor is checked again inside the transaction.
2. Modification: report calls are read-only; approval effects remain confined to scoped targets and atomic review.
3. Forgery: caller identities come from authenticated request context; submitted roles/branch filters cannot grant access.
4. Malicious clients: current-role predicates and independent-review checks remain authoritative beyond hidden buttons.
5. Direct database: restricted runtime tenant RLS and existing browser denials remain unchanged.
6. Secrets: scripts print only fixed checkpoints/codes; no raw records, connection strings or provider errors.
7. Expiry: revoked sessions remain denied by provider-session checks; no cached role fallback was added.
8. Concurrency: actor SHARE locks serialize role/deactivation changes with report/review transactions; existing target locks serialize financial effects.
9. Failure: approval audit/effect failures roll back; staging scripts retain ignored journals if exact synthetic cleanup fails.

## Evidence and limits

The complete backend suite passed 535 tests across 43 suites; the web passed 83 tests across 10 files. Builds/focused backend lint and web lint passed (five existing web warnings). All 18 secret/staging configuration tests passed. `check-staging-report-scope.mjs` exercised actual restricted PostgreSQL report queries: loan/customer assignment mismatch, multiple overdue rows counted once, defaulted/closed loans, future receipts, current branch/demotion/deactivation, self-review denial and independent rejection. Synthetic cleanup was verified. UI changes were build/lint reviewed, not claimed as a physical-device or browser usability study.

This closes the identified report/review defects, not an unlimited application-wide access certification. Historical assignment attribution, business policy approval, physical-device behavior and hosted/off-site facilities retain their documented gates.
