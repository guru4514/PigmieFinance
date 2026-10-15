# Backlog 17 — operational recovery acceptance register

## Objective and completion rule

Current completion decision: [the requirement-by-requirement audit](BACKLOG_17_COMPLETION_AUDIT_2026-10-15.md) confirms external blockers across three consecutive goal turns. Fresh monitor: OFFSITE_BACKUP_UNVERIFIED only; remote backup: disabled and zero successful runs; remote heads unchanged; R2: activation still offered and declined. Independent destination/custody/hosted recovery/alerts and owner admission are not supplied by additional local-only code or receipts. Backlog 17 remains blocked, not complete; preserve all work and resume after concrete external decisions change.

Latest platform-transfer increment: [guarded encrypted platform uploader](PLATFORM_BACKUP_UPLOAD_VERIFICATION.md) now supplies the missing operator transfer path, with authenticated project binding, retained attempt evidence, conditional unique writes and bounded ambiguous failure. Actual existing-archive check-only made zero remote requests; SDK-stub and filesystem/disk-failure tests are local evidence. 671 backend tests/55 suites, 57 standalone tests, final expanded CLI rerun, API build/package and focused checks passed. No R2 activation, remote upload/receipt, retention/escrow or hosted acceptance occurred. This narrows B17-05's code gap without closing its external gate.

Latest migration investigation: [15 October evidence](MIGRATION_HISTORY_INVESTIGATION_2026-10-15.md). Prisma-compatible line endings explain seven raw mismatches, but 0006 remains unmatched in both sources; current object agreement and the unsuccessful local original-blob search do not establish historical bytes. Strict release history checks remain failed. The new read-only diagnostic and all 54 script tests passed with the documented sandbox rerun; no data/history mutation or paid activation occurred.

Finish backup, restore, monitoring and incident response against backlog 17 in PIGMIE_FINANCE_IMPROVEMENT_PLAN.md. A working script or local rehearsal alone does not prove independent off-site durability, key escrow or hosted Auth/Storage/ACL recovery. Preserve source payments, audit rows, identifiers, encrypted archives and existing cleanup journals. Native remains deferred.

Latest authority: [the requested seven-part GitHub/R2 audit](GITHUB_BACKUP_R2_AUDIT_2026-10-15.md) supersedes older pending-approval/publication statements below. The user declined R2 activation; R2 remains off. Earlier argument-safety code is pushed on the feature branch, not main; latest hardening remains local. GitHub backup still has zero successful runs. The broader non-R2 audit found lint/end-to-end/history/historical-reconstruction gates that remain explicit failures, rather than an all-green claim.

## Authoritative audit — 15 October 2026

The current branch is codex/four-priority-stabilization at 00804fb before this increment. Local API configuration presence checks found no R2 retrieval/writer settings, independent backup key/object, monitor database/API target or separate recovery project. A GitHub remote exists, but GitHub CLI is unavailable and remote workflows/secrets/runs have not been verified. Public GitHub metadata subsequently showed five recent ordinary CI successes, but the backup workflow is disabled_manually; its latest five runs failed at the backup-execution stage, with the latest recorded run dated 7 September 2026. Those failures do not identify the credential/configuration cause; logs and remote secrets were not retrieved. No deployments are recorded in the public repository metadata. This does not exclude a separately configured host. The user does not know of additional infrastructure; continue inventory without asking them for secrets or assuming accounts exist.

| Requirement | Baseline evidence | Still needed to close |
|---|---|---|
| B17-01 Public process/database readiness | Existing SELECT 1 health; controller includes unsafe provider details without global filter | Bounded, coalesced probes; separate liveness/readiness; sanitized error and actual HTTP outage tests |
| B17-02 Scheduled processing accountability | Per-loan locks/audits and safe named regressions; errors caught and logged | Durable start/completion/failure, failed partial runs, stale/never-run detection across restarts and workers |
| B17-03 Independent outage monitoring | No independent monitor found | Bounded API/database/Auth probes, fixed reason codes, persisted incident/recovery state and configured external execution evidence |
| B17-04 Required failed-delivery/sync visibility | Exact outbox preserved, explicit conflicts, durable unknown invitations | Operational detection/escalation without automatic financial/email retries; API/provider interruption checks |
| B17-05 Backup production | Authenticated encrypted pg_dump/R2 writer and scheduled workflow | Actual remote successful upload, retention, deletion failure visibility and backup-age alerts |
| B17-06 Independent retrieval/escrow | Authenticated bounded reader and tamper regressions | Selected actual off-site object retrieved separately with matching independently held backup/PII keys |
| B17-07 Last recoverable point and totals | Snapshot table/catalog hashes and local encrypted proof | Timestamped selected recovery point, exact financial/control totals and post-restore comparison; distinguish upload time from snapshot time |
| B17-08 Database/Auth/Storage restoration | Prior isolated PostgreSQL/catalog/private synthetic-byte rehearsal | Fresh current-state rehearsal; hosted destination owners/grants/RLS/private access and fresh Auth sign-in/MFA/revocation checks |
| B17-09 Provider/runtime configuration | Current staging sender/redirect and runtime isolation verified | Recovery inventory, independent secret access, compatible isolated hosted destination, rollback/admission checks |
| B17-10 Incident response | Partial recovery instructions in existing documents | Concrete stop/contain/diagnose/reconcile/restore/admit procedures, responsibilities and outage drills |
| B17-11 Evidence/rollout | Local checkpoint and secret checks | Requirement-level final audit and no unsupported production-complete claim |

## Design and threat review

1. Access: public liveness/readiness reveals only fixed service status. Operational evidence is operator-only with separate least-privilege monitoring access; it never grants staff/MFA access.
2. Modification: only operational metadata and explicit isolated fixtures; source financial/auth/Storage records are preserved except individually journaled synthetic verification objects.
3. Forgery: monitor destinations come from validated operator configuration, not HTTP input; reject credential/query-bearing targets, redirects and unsupported hosts/protocols.
4. Malicious client: no endpoint accepts client claims that a job succeeded or a payment was lost. Durable job evidence comes from narrow runtime functions; no direct browser operational-table grants.
5. Database: bounded read-only health checks, existing tenant access and minimal schema/function privileges. Monitoring credentials cannot read financial/identity tables or write job evidence.
6. Secrets: fixed reason codes and aggregate counts only; no raw provider/driver logs, URLs with credentials, JWTs, email payloads, account identifiers or recovery keys in status/logs/tracked evidence.
7. Expiry: failed credentials are visible outages, never anonymous fallback. Expired offline leases block new capture but retain original outbox records. Restore never bypasses MFA/revocation/assignment.
8. Concurrency: health probes coalesce; separate run IDs retain overlapping worker evidence; existing financial locks/idempotency remain. Incident state updates serialize and retain recovery transitions.
9. External failure: every network/process/database probe is bounded; partial job/backup failures remain failures. External-effect ambiguity never triggers blind resend/recreation/financial replay. Restore validates authenticated archives before destination writes and verifies exact cleanup.

## Execution order

1. Harden health and prove stopped/unreachable/database/provider behavior without touching live payments.
2. Add durable job evidence and independent secret-safe monitoring, with privilege/race/restart/partial-failure verification.
3. Strengthen backup completion/age/evidence and exact snapshot recovery-point/control-total proof.
4. Rehearse current isolated recovery and outage/incident procedures; preserve encrypted artifacts and verify fixture cleanup.
5. Inventory/reach actual external facilities. Complete hosted/off-site/escrow acceptance when authoritative access exists; missing access remains an explicit unmet requirement, not a reduced definition of completion.

## Earlier work evidence (superseded by the verified continuation below)

- Public GitHub backup inspection confirms disabled_manually and backup-execution failures; no remote settings were changed.
- Health/runtime focused checks: 18 tests passed. Scheduled/provisioning/health focused checks: 28 tests passed. New operational job/incident classification checks: 21 tests passed. These are named focused checks, not additive unique full-suite totals.
- A new read-only staging snapshot was encrypted and persisted as platform-4d266ec7-b73f-4ddb-a18b-d96d6762e57b (51 tables, two buckets, zero current blobs). Source was unchanged; local adjacent keys are not independent escrow.
- Restore initially failed under a broad snapshot-comparison phase label. More precise diagnostics prove table count, every-row digest and catalog digest match. Additional phases/private bucket/object/new telemetry checks are still being isolated. Comparison remains strict; no migration is applied to source until rehearsal passes.
- Migration 0010 adds a default-denied operational metadata table and narrow runtime write / monitor read functions with a NOLOGIN least-privilege monitor role. It is drafted, not yet deployed. Existing API process still runs its preceding loaded code; do not restart the new job code against a database missing 0010.

### Migration/rehearsal update

The fresh 51-table snapshot restored with identical table count, every-row digest, complete catalog and bucket metadata. The earlier phase label covered later checks; it was not a row/catalog mismatch. Recreating only the prerequisite schema visibility (pg_restore intentionally omits ACLs) allowed isolated telemetry tests to pass: original rows unchanged, monitor cannot read staff/operational tables or write runs, browser roles cannot read health, partial success and duplicate completion rejected, verification fixtures excluded from real job success. The result is retained in operations-migration-rehearsal.json beside the encrypted snapshot; the disposable cluster was stopped/removed. Hosted ACL/Auth/escrow acceptance remains unproven.

Migration 0010 is now applied to fixed staging, with Prisma completion independently checked. Loan, schedule, collection, cash, amendment and audit row hashes were identical before/after. The new monitor role remains NOLOGIN, non-owner/non-BYPASSRLS/non-inheriting; no monitoring password was provisioned. Development rollout, independent monitor CLI, live role/drill evidence and the broader B17 requirements remain in progress. Do not restart a development API against missing 0010.

## Verified continuation — 15 October 2026

### Signed-in provider inventory follow-up

The user signed into GitHub and Cloudflare. Read-only GitHub inspection now confirms repository settings access and **no repository or environment Actions secrets**. The last failed backup job's visible diagnostic class is **too many command-line arguments** at Dump Database; encryption and R2 upload were skipped. This is stronger evidence than the earlier unknown failure cause, but the repository's present empty secret inventory does not establish its historical contents. No raw job logs, diagnostic values, credential values or account mailbox were copied into this record.

The signed-in Cloudflare account redirects R2 inventory to the subscription activation page. There is no enabled R2 inventory in this account to inspect yet. That page shows $0 due now/$0 base monthly within its Standard allowance and usage-based overages; activation accepts automatically renewing billing terms. A concrete approval question for that subscription is pending. No subscription, bucket, API credential, uploaded backup, remote secret, workflow enablement or public code publication has been created/changed.

Next required sequence: obtain subscription approval; verify actual billing/activation before creating the dedicated private staging recovery destination; inspect and approve the exact scoped writer/retrieval access; preserve independent matching archive/PII key custody; upload only a fresh authenticated encrypted staging platform archive to the approved private destination; independently retrieve/authenticate/restore that exact object and compare snapshot point/totals; verify retention/deletion protection and external alerts. Development/live source uploads and hosted failover admission require their own explicit target/configuration evidence. The old database-only main-branch workflow must not be re-enabled as a substitute for the tested platform recovery implementation.

Migration 0010 is applied and Prisma completion verified in both development and staging. Exact loan, schedule, collection, cash, amendment and audit row hashes were unchanged in each environment. Staging now has an actual separately credentialed monitor login, verified over TLS: no superuser/BYPASSRLS/ownership/inherited role, no staff or operational-table access, no run-writing function access, aggregate health only. Its credentials are restricted in ignored `.env.operations`; development's monitor role remains NOLOGIN. The owned local staging API runs the new compiled job/health implementation.

The independent one-shot monitor verifies process/database readiness, public Auth key availability and durable job health. It persists fixed-code incident and recovery transitions under an exclusive lock; malformed state, failed writes and competing/stale locks never become healthy results. Eight filesystem/evidence tests verify cold restart, competing/dead-owner lock preservation, corrupted state, failed atomic replacement, absent/tampered/truncated evidence, stale upload and invalid timestamps. Thirteen staging isolation tests passed. Windows sandbox restrictions denied one atomic rename test; the same isolated tests passed outside that sandbox. No platform behavior was weakened to accommodate the restriction.

An actual stopped-API drill first checked no active runtime write transactions, stopped only the verified owned staging process, recorded API_UNREACHABLE independently, and restarted that exact service. A later run retained the recovery transition. Actual restricted-runtime global overdue processing was invoked only after proving zero eligible loans; report-only provisioning cleanup remained disabled. Both jobs recorded durable successes; financial/audit row hashes were unchanged. The separate existing synthetic financial job suite passed two workers, concurrent payment, reversal, midnight, strict 90-day/defaulted lifecycle and restart, with exact fixture cleanup; its fixture-only processing deliberately cannot record a global cron success.

Current encrypted staging artifact platform-9f89eafb-72ea-4c09-88a4-91968e91a556 restored all 52 tables, schema, bucket metadata and a private 67-byte synthetic PNG exactly. Fresh development artifact platform-687f20fb-09cb-438d-8e0e-2842d4bf8b4b restored all 53 tables and catalog exactly. Both version-2 proofs also matched exact financial controls by currency/status (including reversed payments, payment method, cash states and missing historical allocation-component counts). Values remain decimal strings in restricted ignored manifests; they are omitted from console output. Snapshot observation time comes from the source database, separately from object upload/retrieval time; no WAL point-in-time replay is claimed. Old version-1 proofs retain their original comparison shape.

During the first new PNG run, the isolated restore succeeded but additional diagnostic JSON broke the wrapper's single-result parser, which escaped its asynchronous error handler. Diagnostics now go to stderr, malformed child results reject through the normal cleanup path, and the original exact fixture was removed with absence verified. The corrected whole run then passed and removed its own exact fixture. Retained encrypted artifacts were preserved throughout; no application payment/outbox identifiers were changed.

The off-site reader now records actual remote object modification time separately from retrieval. The monitor can consume only its contained retained off-site receipt with matching bounded ciphertext checksum/length, authenticated/parser-success flags and valid timestamps. Old uploads remain stale after fresh retrieval. This validates operator-produced evidence, not a compromised operator or independent key custody. No matching actual remote receipt exists yet, so the current live monitor correctly reports only OFFSITE_BACKUP_UNVERIFIED; it sends no messages.

Read-only provider dashboard inventory confirms the Pigmie organization has development and staging projects only; no separate recovery project is present. Its Free Plan backup page explicitly says project backups are not included. GitHub's browser session is signed out, the backup workflow is manually disabled and its 25 listed runs all failed. Cloudflare also opens at sign-in; no R2 credential/store/key configuration is available locally. Other organizations were not inspected or reused. No upgrade, new account/project, provider configuration, remote workflow change, public push or external notification was performed.

The incident procedure is [OPERATIONS_INCIDENT_RUNBOOK.md](OPERATIONS_INCIDENT_RUNBOOK.md). It defines containment, exact-ID reconciliation, safe job/email handling, backup/restore/admission, lock recovery and current technical thresholds. It distinguishes local desktop/database evidence from hosted Auth/MFA/RLS/private Storage recovery and physical-device testing.

### Acceptance status

Latest writer batch verification: **665 backend tests / 54 suites**, API build, strict backup-writer type check, focused lint and working/index secret scans passed. No fresh browser/device or remote-upload evidence is inferred from this batch.

Writer continuation: review identified unbounded failure cleanup and an unsafe inference from SDK abort acknowledgement to upload quiescence. The writer now bounds cancellation, preserves ambiguous encrypted candidates as requires-review, closes the client and avoids deletion racing an unsettled upload. New timestamp-plus-run-UUID keys prevent overlapping writers choosing the same key; original keys remain admitted. Four cancellation regressions cover acknowledged, rejected, hung and late-rejected abort, alongside eight existing retrieval/admission cases. These are controlled tests with no off-site write or deletion; actual remote configuration/access and acceptance remain required. Provider access was rechecked and both GitHub/Cloudflare remain signed out.

Final local verification for this increment: **661 backend tests / 53 suites**, **22 monitor/staging script tests**, **8 secret-scanner tests**, API build, strict off-site-reader type check, focused ESLint and script formatting passed. The normal isolated staging web type-check/build also passed with existing bundle/dynamic-import warnings. The latest monitor check retained only OFFSITE_BACKUP_UNVERIFIED. The receipt path additionally rejects another project's artifact or a database-only archive without authenticated project binding. A retained version-1 development archive restored all 52 original tables/catalog exactly; no new financial-controls claim was fabricated for that old proof. Public/hosted publication and external acceptance remain open.

| Requirement | Current result | Remaining gate |
|---|---|---|
| B17-01 | Bounded/coalesced read-only probes and separate sanitized liveness/readiness implemented; stopped-API recovery exercised | Hosted process/database outage acceptance |
| B17-02 | Durable start/outcome, partial failure, multiple-worker IDs, least privilege and stale detection verified; financial lifecycle suite passed | Hosted scheduler rollout/age observation |
| B17-03 | Independent local monitor, retained outage/recovery and restart/write/lock checks verified | Independent external periodic runner and approved delivered alert/runner-failure proof |
| B17-04 | Existing visible outbox conflicts and durable unknown delivery preserved; containment procedure documented | Central operational sync/delivery detection and hosted provider interruption acceptance |
| B17-05 | Encrypted database writer, guarded existing-platform-bundle transfer and separate freshness evidence path verified locally | Repair failed disabled remote workflow, actual approved platform upload, retention and deletion-failure tests |
| B17-06 | Authenticated reader/tamper foundation retained | Actual separate off-site retrieval and independently held matching archive/PII keys |
| B17-07 | Fresh database-clock snapshot observations, exact financial controls and restored row/catalog equality verified | Select and verify the actual independent off-site recovery point; approve RPO/RTO/loss interval |
| B17-08 | Fresh development/staging isolated restore and synthetic private-byte round trip passed | Compatible clean hosted recovery destination with owners/grants/RLS/Auth/MFA/revocation/private Storage admission |
| B17-09 | Actual project/plan inventory and configuration separation recorded | Independent secret custody, hosted runtime/provider recovery and rollback admission |
| B17-10 | Concrete runbook and local API/job/recovery drills recorded | Named on-call/custodians, approved response targets and independent delivered incident drill |
| B17-11 | Source scans/checkpoints and scoped regression evidence recorded | Final requirement audit after external gates; backlog 17 remains open |
