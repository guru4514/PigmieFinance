# Backlog 14: bounded offline field workspace

## Gaps identified before implementation

The existing v1 outbox commits before sending, retains original payment IDs/photos,
checks exact acknowledgements, and serializes synchronization using Web Locks.
Recovery can count account-owned entries after cold restart, but assigned data is
only in memory. Readiness is unclear, the offline banner overstates cached access,
and profile failure prevents an operator from viewing individual conflicts.
Existing desktop evidence covers recovery, not newly recorded offline payments.

## Authorization and threat design

1. Access: explicit online preparation by an MFA-verified agent only. Store a
   minimal current due-list snapshot keyed by auth account, organization and staff.
   No generic cached-role fallback into management/customer routes.
2. Modification: only provisional cash collections for loans in that snapshot;
   existing outbox owns durability and original identifiers. No offline financial
   balance, assignment, approval, reversal or evidence-permission changes.
3. Forgery: a local snapshot is not a server credential. Every synchronization
   request still uses the normal authenticated API and current access checks.
4. Malicious clients: browser storage/clock/session hints can be edited. They are
   UI restrictions, never trusted by the server; DTOs, MFA, revocation, assignment,
   exact replay and transactional financial checks remain authoritative.
5. Direct storage: browser profiles are not encrypted vaults. Minimize saved data
   to borrower name, loan code/ID and estimated due; no phone/address/KYC/token.
   Preserve existing database tenant isolation and private evidence controls.
6. Secrets: store no new tokens or keys. No customer details or raw HTTP/provider
   error payloads in verification output. Device storage alone is not a backup.
7. Expiry: preparation expires at the earlier of eight hours, current session
   expiry or the end of the Indian business day. Require the same unexpired AAL2
   session even offline. A known server authorization denial invalidates readiness.
   Offline revocation/reassignment cannot be detected instantly: stale names/due
   and provisional capture remain possible within this bound; server acceptance
   always rechecks. Expiry hides assigned data but does not delete pending work.
8. Concurrency: preserve outbox readwrite transaction duplicate-loan exclusion,
   Web Locks and server idempotency. Read the prepared snapshot again at capture;
   notify other tabs of changes, and refresh on focus/reconnect.
9. Failure: never show ready before committed snapshot and outbox read/write
   probe succeed. Storage errors block new capture; unavailable is not empty.
   Interrupted uploads/conflicts retain original payment and evidence. No silent
   deletion, ownership transfer or changed-ID retry.

Native work remains deferred. Physical Android/iOS storage, process killing,
camera/GPS and eviction checks remain separate from desktop browser evidence.

## Implemented web workflow

Agents open **Prepare or open offline assigned collections** from collections,
or **Open prepared offline collections** from account recovery. Preparation uses
fresh `/auth/me` and agent-only `/collections/offline-assigned` requests. The new
endpoint reuses the existing scoped due-list calculation and current API guards;
a role change between requests cannot return a manager's broader list. Preparation verifies
an activated application service worker, probes the original outbox with an
add/delete in one transaction, then commits minimal assigned data to a separate
IndexedDB database. It never upgrades or deletes the v1 payment outbox. Persistence
requests are best effort, with a visible retention warning either way.

The dedicated `/offline-collections` route is cached as an app-shell navigation.
It shows prepared-at/expiry, stale-balance/assignment warnings, and provisional
cash capture only while disconnected. Capture rereads account/session/readiness;
the original outbox transaction prevents duplicate pending payments for a loan.
Known authorization denial or storage write failure disables readiness. A runtime
denial also blocks readiness in memory if its database deletion fails. Existing
payment identifiers, original evidence and ownerless legacy records are retained.
There is no offline login, automatic ownership transfer or cached management role.

Own provisional-work summaries (identifier, amount, confirmation/error) remain
visible to the same unexpired MFA session after assigned data is invalidated.
They contain no borrower name, loan identifier or evidence path and confer no
sync authority. Expired/signed-out sessions cannot see details or capture; reconnect
using the original account to recover the preserved outbox. Known conflicts advise retrying the original operation or administrator
reconciliation; they never offer deletion or a new-ID replacement. Cross-tab
BroadcastChannel updates and focus/reconnect refresh make saved/conflicting work
visible. Existing Web Locks and exact server replay handling remain authoritative.

## Executed verification — 14 October 2026

- Backend **567 tests / 44 suites** passed, including agent-only preparation,
  changed manager/administrator/accountant denial and authenticated MFA admission.
  The initial sandbox run denied
  localhost connections for 19 HTTP tests; the complete permitted rerun passed.
- Web **110 tests / 12 files** passed. New cases cover minimal persistence,
  reopening storage, account switching, missing MFA/signed-out/expired sessions,
  clock rollback, eight-hour and Indian-midnight bounds, wrong roles/malformed
  data, account change during preparation, competing captures, forbidden loan/
  date/method, connected capture, 401/403/409 retention, quota and read failures.
  Existing outbox tests cover lost acknowledgements, mismatched confirmations,
  exact evidence preservation, interrupted upload and registration retry.
- Actual isolated desktop Chrome tested online preparation with synthetic API
  responses, an injected IndexedDB write failure (no false saved result), recovery
  through re-preparation, two real tabs racing one loan, exactly one durable row,
  updates in both tabs, and the actual synchronization lock delaying transmission
  until released by the other tab. A synthetic 403 preserves the original payment
  and visible conflict while both tabs lose borrower data/readiness. This harness
  bypasses worker transport for API interception; it does not claim live staging
  browser authentication.
- Separate actual service-worker desktop testing passed offline cold navigation,
  account switching/back, new provisional collection recording, full browser
  process restart with assigned data and both payments retained, expired-session
  denial, consented worker upgrade and isolated storage deletion. Its assigned
  fixture is seeded; preparation/API authorization is verified separately above.
  Browser profile fixtures were removed. Physical storage filling/eviction and
  power-loss durability are not proved by injected API failure or browser close.
- Actual restricted staging financial verification passed assigned-data scope,
  tenant mismatch denial, reassignment removing the old agent's loan, unchanged
  balances on denial, exact original owned replay, lost commit acknowledgement,
  private evidence registration/download and existing financial race/rollback
  checks. An initial verification assertion incorrectly expected every old-agent
  row to disappear; unrelated loans remained legitimately assigned. It was changed
  to check the reassigned loan specifically. Both fixture sets were cleaned with
  absence verified. No application scope was broadened. The fixture run emits a
  pg future-version concurrent-query deprecation warning; no dependency change or
  financial failure was introduced.
- Actual isolated staging API/provider MFA checks passed first-factor denial,
  second-factor acceptance, inactive staff denial, both-device global sign-out /
  refresh revocation, factor recovery and deleted identity denial. The initial run
  lacked a running API and cleaned up; the isolated API rerun passed and its API,
  provider and database fixtures were stopped/removed. The final API rerun also
  verifies the new preparation endpoint against actual provider tokens: first
  factor denied, agent accepted, changed administrator role denied, inactive and
  globally revoked sessions denied.
- Both builds, focused backend lint and web lint passed (five existing warnings). Normal staging web
  output was restored after dummy browser builds. Source/index secret scans and
  whitespace checks passed for the local checkpoint.

## Physical-device and operational acceptance still open

Backlog 14's web increment is implemented; its complete field-use acceptance is
not closed. Record Android/iOS model, OS, browser/installed-PWA mode and exact build
for online preparation → airplane-mode cold start → capture → process kill →
reconnect, account switching, real expiry/revocation, reassignment, camera/GPS and
interrupted evidence, multiple tabs, quota/OS eviction and worker upgrade. Use
synthetic data and independent expected totals; verify original IDs and cleanup.
No physical devices or operator hardware recovery were exercised here.

Unsynced device loss/site-data clearing cannot be recovered from server backup.
No encrypted export/key/retention policy was invented. Keep the agreed independent
cash record during pilot shadow operation, sync promptly, and review conflicts
before collecting again. Offline revocation is inherently stale inside the stated
bound; these local hints do not provide cryptographic device authorization or
prevent a device-profile owner from inspecting storage. Hosted/off-site recovery,
human cash custody/reconciliation policy and business acceptance remain gates.
Native work stays deferred while the core web/device acceptance is completed.

## Connected-form offline mutation — design

1. Access: same active staff context; disconnected capture requires the existing prepared agent workspace and AAL2 lease.
2. Modification: local provisional outbox only; stable original payment identifiers and server reconciliation unchanged.
3. Forgery: online/offline UI is not authorization; disconnected recording checks current session, exact owner, prepared loan/date and bounded lease.
4. Malicious client: server MFA/revocation/assignment checks remain mandatory on upload; no cached profile authorizes server writes.
5. Database: same IndexedDB transaction and separate outbox; no destructive upgrade or cleanup.
6. Secrets: no tokens or personal identifiers in tracked diagnosis.
7. Expiry: expired/unprepared/switched accounts cannot start new offline capture; existing payments remain preserved for recovery.
8. Concurrency: always-run mutation commits locally instead of pausing in React Query's volatile offline mutation cache; same per-loan and cross-tab transaction/lock/idempotency checks remain. A pending-save unload warning is best effort, not a durability guarantee.
9. Failure: only transaction completion returns saved; quota/storage errors block success. New capture through the ordinary form uses the same offline authorization as the prepared page. Server failure preserves the original outbox operation.

## Collections readiness entry point — design

1. Access: visible to agents in their existing protected collection route; session/MFA still required by preparation.
2. Modification: preparation invokes the existing scoped service and saved lease, never creates payments.
3. Forgery: display state is not authority; actual capture retains all session/owner/loan/date checks.
4. Client: status is derived from the existing validated snapshot, not a local ready flag.
5. Storage: separate existing workspace/outbox; no clearing, migration or browser grants.
6. Secrets: show date/loan count/expiry only; no credentials, account IDs or loan identities in readiness notices.
7. Expiry: refresh status at lease expiry, account change, focus and connectivity events; no stale account readiness display.
8. Concurrency: block duplicate preparation clicks and ignore stale async reads; cross-tab workspace events refresh status.
9. Failure: storage/read/preparation failures visibly block readiness without claiming saved payment loss. Offline users get reconnection guidance; existing outbox is preserved.
