# Pigmie operational incident and recovery runbook

Current evidence: 15 October 2026. Read BACKLOG_17_OPERATIONS_RECOVERY.md before claiming acceptance. The engineer operates diagnosis and isolated rehearsal; the organization owner must approve recovery-point loss, financial reconciliation, spending and admission of a restored service. A named on-call owner, backup custodian and independent key custodian still need assignment.

## Detect and preserve

Run `node pigmie-api/scripts/monitor-operations.mjs` from the repository root using the separately restricted, ignored `pigmie-api/.env.operations`. Exit 0 means the configured checks passed, 1 means active incidents, and 2 means monitor execution/state failure. An execution failure is never a healthy result. No email, webhook or other message is sent by this command. External periodic execution and an approved alert destination remain required; monitoring on the same laptop does not survive laptop failure.

The monitor uses only a read-only aggregate login, fixed API origins and public Auth key availability. It records bounded fixed-code opened/recovered transitions in `.recovery/operations-monitor/state.json`. Keep this incident evidence; do not clear it to hide an alarm. Current thresholds: overdue-job last success within 30 hours, report-only provisioning within 45 minutes, unfinished job older than 30 minutes, off-site object/upload verification within 30 hours. These are technical defaults pending owner-approved RPO/RTO and response targets. Public key availability does not establish complete sign-in, MFA or revocation health.

Before stopping any service, identify its exact owned process and check in-flight write transactions. Pause new admission and scheduled writers if integrity is uncertain. Preserve original client payment IDs, server receipt IDs, outbox entries, pending evidence, delivery-attempt journals, job IDs and encrypted archives. Never ask staff to clear site data or resubmit with a new payment identifier.

## API or database outage

`API_UNREACHABLE`: check independent process liveness and host/network reachability. `API_NOT_READY`: the process is reachable but its bounded database transaction failed. `JOB_STATE_UNAVAILABLE`: inspect the independent monitor login/connection separately; do not grant broader financial privileges to make the probe work. Use fixed error classifications; raw URLs, SQL, provider bodies and credentials do not belong in public logs or incident messages.

When the exact owned service has been repaired, verify liveness, database readiness, current authenticated actor/MFA admission, and a read-only assigned-data request. Check pending transactions and original payment IDs before allowing sync. One success does not erase the original incident; retain the recorded recovery transition. Never restart unrelated local listeners or hosted processes based solely on a port number.

## Auth, Storage, sync or email interruption

Provider outage must deny fresh authorization safely. Do not disable MFA, revocation, current assignment, tenant checks or certificate verification. Existing bounded offline authorization only permits its prepared provisional workflow; it cannot confirm server acceptance. On reconnection recheck the actual current session and assignment before posting the preserved original ID.

Interrupted Storage upload: retain the original outbox ID and photo until the existing scoped upload/reconciliation path confirms the result. Do not discard evidence or fabricate server confirmation. A visible conflict requires operator review against actual server payment/assignment state. This release has no central fleet-wide sync-failure feed; local conflict visibility is not an external operations alert.

Unknown invitation/recovery email: retain the durable attempt journal and inspect independent provider send/confirmation evidence. No automatic resend, account recreation, password change or confirmation override. A verified pre-delivery failure follows the existing paused, audited reconciliation procedure, then requires explicit authorization for a new message. Do not include the mailbox, token link or provider body in general incident logs.

## Failed, stale or unfinished scheduled job

Each job has a unique durable start and one completion. `JOB_NEVER_SUCCEEDED`, `JOB_STALE`, `JOB_FAILED` and `JOB_STUCK` are separate conditions. Inspect aggregate health with the monitor role; access detailed metadata only through an authorized operator. An unfinished run after process loss is retained as evidence. No utility currently closes it automatically.

Before a deliberate rerun, reconcile committed loan/audit effects and existing job IDs. Existing tenant locks and financial idempotency remain mandatory. Provisioning cleanup stays off unless separately authorized; a report-only successful inspection is not successful deletion. A fixture-scoped test must never mark an organization-wide cron successful. Do not retry the financial callback just because recording its completion failed.

## Backup failure, age or uncertain deletion

Inspect writer exit status and remote run status. Preserve the failed run and any incomplete-object cleanup result. The current remote backup workflow is manually disabled and has failed historical runs; do not enable it before validating its actual target, secrets, compatible dump client, storage policy and independent retrieval.

The existing workflow writes encrypted database archives to R2. It does not copy Storage blob bytes or provider settings. Database-only success therefore cannot satisfy platform recovery. Never delete the last independently verified recovery point when a new upload or its cleanup is uncertain. Retention/object-lock rules, access separation and deletion tests still require actual off-site configuration and approval.

For an approved existing encrypted platform bundle, the separate operator command `node pigmie-api/scripts/upload-platform-bundle.mjs platform-<uuid> --check-only` checks bounded contained ciphertext, authentication and expected project without a remote request. Supply BACKUP_PROJECT_REF and the matching BACKUP_ENCRYPTION_KEY privately; adjacent key files are never read. Explicit `--upload` additionally requires approved R2 settings and writes flushed candidate/result evidence beside the source archive. It uses conditional unique creation, no SDK retry/delete and a bounded deadline. Review any retained candidate with a missing result or requires-review outcome before another deliberate attempt. Acknowledgement is not independent retrieval/restore, and this command cannot clear the monitor warning. Read PLATFORM_BACKUP_UPLOAD_VERIFICATION.md; no real R2 acceptance is claimed. Do not run upload mode until destination/spending/data-transfer approval exists.

Writer failure follow-up: new object keys add a random run UUID after the timestamp, preventing same-clock overlapping writers from selecting the same key; the reader still admits original timestamp-only keys. Cancellation is bounded to ten seconds and its fixed result distinguishes SDK acknowledgement from actual remote state. The installed SDK only signals abort; it does not prove remote quiescence. Failed/ambiguous encrypted candidates therefore remain `requires-review`, with no automatic deletion racing a possibly completing upload. Record the exact generated candidate from the failed run, inspect it independently after all writers stop, authenticate any retained candidate before considering it usable, and apply only approved retention/deletion policy. Neither an abort acknowledgement nor a delete request alone proves recoverability or object absence.

Use the existing `verify-offsite-backup.ts --retain-encrypted` with retrieval credentials and matching decryption key supplied privately through the approved store. It retrieves a selected actual remote object, authenticates the complete archive before parser use, and retains only encrypted bytes plus a receipt under `.recovery/offsite-<uuid>`. The receipt records upload modification time separately from retrieval verification. Neither proves a database snapshot/replay point or independent key escrow.

Set `MONITOR_OFFSITE_EVIDENCE=offsite-<uuid>` privately only after that separate verification succeeds. The monitor accepts only a contained retained off-site receipt, parser/authentication flags, valid timestamps and matching retained ciphertext hash/length. Missing, old-format, malformed, future or modified evidence stays unverified; an old upload stays stale even after recent retrieval. This is operator-produced evidence, not a cryptographic attestation against a compromised operator. Key custody and hosted restore acceptance remain separate.

The receipt must also name this exact project from authenticated platform-bundle metadata. A different project's artifact or an unbound database-only dump cannot clear this project's warning. The current database-only remote writer therefore still needs a separately verified platform recovery artifact/origin path; setting a project name by hand is not a substitute.

## Isolated restore and reconciliation

1. Select an authenticated recovery archive and record the source-database observed snapshot point, archive checksum, actual blob inventory and restore-tool version. A recently uploaded old snapshot is still an old recovery point. Independently obtain the exact matching archive and PII keys; adjacent keys on the source laptop are not independent escrow.
2. Preserve and pause the source. Never restore managed Auth/Storage schemas into an existing live provider project. Use a clean compatible disposable PostgreSQL destination for local rehearsal, or a separately approved compatible hosted recovery project with vendor-supported recovery controls.
3. Run `node pigmie-api/scripts/restore-platform-bundle.mjs platform-<uuid>` only for the contained encrypted local platform bundle. It authenticates first, restores to a loopback disposable database, compares every table row and schema digest, exact currency/status financial controls for version-2 proofs, bucket settings, object references and blob bytes. Version-1 retained proofs keep their original strict comparison shape. The destination cluster is removed after the check; the encrypted artifact is retained.
4. New exports use the source database clock and MVCC visibility, not upload time. Financial controls keep exact PostgreSQL decimal strings and separate loan/schedule status, reversed collections/payment method and cash-deposit status; nullable legacy allocation components are counted explicitly. Detailed totals remain in the restricted ignored manifest and are omitted from console output.
5. Compare original loan/schedule/collection/cash/amendment/audit totals and all restored data. Reconcile payments accepted after the selected snapshot using original immutable identifiers and authoritative records; do not invent missing history or automatically replay uncertain payments. Require owner approval of any unrecoverable interval.
6. Local restoration uses an isolated in-memory blob adapter and skips hosted ownership/ACL restoration. Before admitting a hosted destination, independently prove owners/grants/RLS, private bucket/public denial, scoped signed operations, current staff/tenant/assignment, fresh password sign-in/MFA/revocation and provider redirect/sender configuration. No hosted acceptance is inferred from local hash equality.
7. Release only after independently reviewed reconciliation, tested rollback, approved traffic/admission change and a newly verified off-site backup of the recovered system. Keep the original source and old recovery point until that approval.

## Interrupted monitor or storage failure

An exclusive `monitor.lock` prevents overlapping local writers. A second runner exits 2; it does not remove another runner's lock. After an interruption, pause all configured runners, verify the recorded owner process has exited and that no monitor is active, preserve the lock/state as incident evidence, and have the operator remove only that reviewed lock before resuming. Never use age alone to delete a lock, and never delete the incident state to work around corruption. Atomic state replacement preserves the previous complete file on write failure; treat disk/permission/corruption failures as monitor failures requiring an independent runner alarm.

## Recorded drills and remaining admission gates

The owned local staging API was stopped after a no-write-transaction preflight; the independent monitor recorded outage and recovery after an exact-process restart. Actual restricted-runtime no-op overdue and report-only provisioning runs recorded durable successes with unchanged financial/audit hashes. Fresh encrypted staging and development restores matched rows/schema/financial controls; a private staging synthetic PNG matched byte for byte and its exact source object was removed with absence verified.

These are local desktop/operator drills. Hosted failover, independent alert delivery, off-site retention/retrieval/key-custody acceptance and physical-device recovery are not verified. No production outage, real collection replay, recovery email or financial write was performed for these drills.
