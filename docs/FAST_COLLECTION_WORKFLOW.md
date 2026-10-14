# Collection recording and controlled staging activation — 14 October 2026

## Threat and failure design

1. Access: retained authenticated/MFA/assignment admission; provisional acknowledgements use only the recording account's original payment.
2. Modification: no loan terms, balances, provider identities or outbox IDs are changed. Receipt presentation cannot authorize or confirm payment.
3. Forgery: exact validated server acknowledgement determines confirmation; caller-supplied display data never becomes a server receipt or balance.
4. Malicious client: server validation remains authoritative. Amounts retain finite/positive/two-decimal validation; local save precedes transmission.
5. Direct database: no new schema, grants or operator runtime credentials. Original IndexedDB store and transaction rules remain.
6. Secrets: no credential-bearing activation links; provisional receipt sharing is disabled. Staging email opt-in is limited to an explicit operator-configured recipient allowlist.
7. Expiry: current server session/revocation/assignment rechecks remain. Local acknowledgement is not offline authorization or sign-in evidence.
8. Concurrency: existing per-loan durable save exclusion, stable client IDs, cross-tab locks and exact replay preserved. Once saved, receipt stays visible and another submission is blocked.
9. External failure: no automatic GPS prompt/delay; optional evidence failures remain visible. Unknown payment outcomes remain provisional; email readiness never implies provider delivery. Staging activation remains blocked without explicit configuration and an approved mailbox.

## Implemented workflow

Quick collection keeps its due amount and cash default. GPS is requested only by the optional location action; optional photo and notes do not block normal capture. Amount validation rejects non-finite/nonpositive/sub-cent values before submission. Quick and standalone capture use the Indian business date and the original durable submit/sync path. Local saves open provisional acknowledgements; confirmed receipts use exact validated server IDs, amounts and dates. The quick receipt is owned by the page so removing a fully paid due row cannot remove the receipt. A prepared offline account can reopen its own saved acknowledgement after restart while its bounded snapshot remains valid.

English/Hindi receipt text uses clear status/help and complete payment/loan references. No shortened IDs become invented official receipt numbers. Missing/current balances do not become historical receipt balances. A loan without a recorded collection cannot generate a frontend payment receipt from its principal or next installment. Reversed history has a visible reversed record, with receipt sharing disabled; exported server PDF also marks reversal and uses actual server number/reference, date/method/status and exact two-decimal amount. Print retains the provisional/reversed explanation. Optional-photo delivery/cash handover are distinct from payment confirmation. Original rows, allocations, schedules, outbox schema and payment IDs are unchanged.

## Controlled staging activation

Staging now supports an explicit, bounded exception rather than unconditional suppression. It requires `STAFF_INVITATIONS_ENABLED=true`, `STAGING_EMAIL_PROVIDER_VERIFIED=true`, and `STAGING_STAFF_INVITATION_RECIPIENTS` containing one to five exact approved mailboxes. No wildcard, empty or malformed entry is accepted. The launcher validates these fields, passes them only to the API and excludes ambient/browser/maintenance exposure. A direct request for an unapproved recipient stays suppressed. Normal current administrator/MFA/tenant/identity/bans/cooldown/unknown-outcome checks remain mandatory; creation never sends email.

Read-only public provider capabilities confirmed email authentication enabled and confirmation required. Actual staging flags remain off and provider verification is absent; no management credential is configured. The requested user-controlled test mailbox has not been supplied. No existing staff identity or provider settings were changed and no actual invitation was sent.

Before enabling delivery, the operator must verify the sender/SMTP and the exact `http://localhost:5174/update-password` redirect in staging URL Configuration. The default provider SMTP limits recipients to project-team addresses; other mailboxes need approved custom SMTP ([official SMTP guidance](https://supabase.com/docs/guides/auth/auth-smtp)). Redirect and Site URL are provider settings ([official redirect guidance](https://supabase.com/docs/guides/auth/redirect-urls)). Do not paste SMTP passwords or management tokens into chat or tracked files. Record verification in the ignored staging configuration only after checking the actual settings, then enable the approved mailbox and request its invitation from the existing Account Setup UI. Verify inbox receipt, matching identity, password setup, MFA and current assignment. A local localhost link works on this computer; a phone needs a separately approved reachable origin, not a changed financial schedule or MFA bypass.

## Verification and open acceptance

- Backend: **612 tests / 48 suites**, including real valid PDF parsing/extracted reversal/reference/date/amount evidence; build and focused lint passed.
- Web: **136 tests / 16 files**, type-check and lint passed (five existing warnings). Full-reference/date/rounding/pending semantics covered without changing financial calculation.
- Nineteen secret/staging configuration tests passed, including API-only flags and rejection of broad/unverified mailboxes.
- Live synthetic provisioning/tenant/actor/identity races and real provider journal verification passed with mocked delivery; own fixtures cleaned and no actual invitation/recovery email sent.
- Synthetic desktop fast-entry checks passed: no automatic GPS/evidence, confirmed receipt retained after due-row removal, unknown HTTP result keeps an exact durable original provisional payment, sharing disabled, second capture blocked, Hindi standalone acknowledgement displayed. Existing field UI regression also passed.
- Actual desktop service-worker cold capture/restart/account switch/expired session/update/storage-loss checks passed; offline acknowledgement opens after capture and is reopenable after full browser restart. These are desktop fixtures, not physical Android/iOS evidence.

The browser harness was corrected for a test port/startup condition, required nullable branch field, exact borrower heading selection and waiting for queue readiness. Product account/queue guards were not weakened to accommodate fixtures. Normal staging assets are restored and inspected after synthetic builds; source/index scans precede the exact local commit.

Remaining acceptance: approved mailbox/provider configuration and actual recipient activation, physical-device/power-loss/eviction checks, observed field task timing and language comprehension, wider translated recovery/errors and independent SQL delivery monitoring/operator reconciliation. Backlog 15 has a verified recording/receipt increment; human/device/pilot acceptance and the larger plan are not marked complete. Native remains deferred.

## Daily collection reporting correction — design

1. Access: existing scoped staff authentication/MFA/current guards remain.
2. Modification: read-only route membership and displayed counters/date guidance; no payment edits.
3. Forgery: selected date remains controller-validated; payment date stays actual Indian business day.
4. Malicious client: server applies tenant, assigned-agent and manager branch predicates to both unpaid and completed-payment rows.
5. Database: existing tenant transactions, no new grants/schema.
6. Secrets: no credentials or customer identifiers in tracked evidence.
7. Expiry: normal server session/revocation checks unchanged; pending offline amounts remain explicitly provisional.
8. Concurrency: confirmed mutation invalidation remains; completed loans no longer disappear from same-day counters. Reassignment still limits agent scope.
9. Failure: errors remain unavailable rather than zero; reversed payments excluded. Date-specific confirmed amounts do not claim future-day collections. Visited denotes a recorded payment, not GPS proof or complete repayment.
