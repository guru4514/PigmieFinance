# Staff activation and invitation recovery — 14 October 2026

## Design and threat analysis

1. Access: existing staff authentication, provider session/revocation, MFA and org-admin guards; service rereads and locks the current administrator.
2. Modification: only an active saved staff identity in the actor's organization; no email/identity changes, new accounts, adoption or password/confirmation overrides.
3. Forgery: UUID target only; redirect is server configuration, never client input. Provider identity and normalized email must match the saved link. Unconfirmed identities additionally require the existing provider-owned organization/provisioning markers.
4. Malicious client: UI gating is convenience; service checks all rules and provider bans. Status does not authorize sign-in or assignments.
5. Direct database access: existing restricted runtime/tenant transactions retained; no schema/browser grants. Delivery journal lives in provider-owned app metadata, not client-editable user metadata.
6. Secrets: public response contains status/timestamps only; never links, tokens, provider bodies or credentials. Password setting remains provider-controlled.
7. Expiry: session/MFA guards stay mandatory. Expired links may be requested again after cooldown; password page must visibly handle missing/expired session and retain normal MFA admission.
8. Concurrency: actor/target locks serialize current authorization and delivery attempts. Journal is persisted before send and survives database rollback/process crash. No automatic retries of external effects. Unknown outcomes require operator review; known requests have a fifteen-minute cooldown.
9. External failure: bounded provider calls; failure before durable journal causes no send. Interrupted send or completion-write failure leaves durable unknown outcome. Staging defaults to suppressed email; the later controlled allowlist exception and its verified configuration gates are documented in FAST_COLLECTION_WORKFLOW.md. Provider acceptance is not delivery confirmation.

## Scope

Create saves the identity and staff record without sending email. An administrator explicitly reviews existing staff through Account Setup and requests an invitation (unconfirmed identity) or password recovery (confirmed identity). No actual emails or provider-setting changes are authorized by this engineering run. The provider journal is bounded to the latest sixteen attempts; independent SQL delivery/event monitoring remains broader backlog work.

## Implementation and verification

GET/POST `/staff/:id/account-setup` retain guarded admission and ordered actor/target locks. GET reads confirmation and the journal without sending or writing. POST uses server-selected identity/email/redirect, records unknown before the external effect and marks only acknowledged requests as requested. Creation no longer sends before the staff transaction commits. No automatic external retry, recreation, confirmation/password override or credential-bearing link is returned. A confirmed identity uses password recovery rather than an invitation, following [Supabase's invitation restriction](https://supabase.com/docs/guides/auth/users). Request acknowledgement is not inbox delivery.

Account Setup is in the administrator's existing staff row menu. It separates email confirmation from password/MFA readiness, shows suppression/cooldown/unknown outcomes, validates responses and blocks requests when status is unavailable. Password setup visibly handles absent/expired sessions and provider link errors, rechecks the session on submission, catches network failures and retains normal protected MFA admission.

- Full backend regression: **600 tests / 46 suites** passed. Final next-action label correction passed all **54 focused staff tests**, build and focused lint.
- Web regression: **131 tests / 15 files**, type-check, normal staging build and lint passed with the same five existing warnings. Normal staging assets restored after browser fixtures; expected public target, absence of dummy key and recognized credential categories checked.
- Live restricted staging suite passed twice. Real provider identity/journal writes used synthetic delivery adapters. Two overlapping requests produced one attempt; a new service instance read requested/cooldown state. A lost acknowledgement persisted unknown and prevented another request after restart. Original staff/provider identity remained. Existing provisioning compensation, branch, orphan cleanup, tenant/actor races, portal/private document and push checks passed; synthetic rows/provider accounts removed with cleanup verified. No actual invitation, recovery email, SMS or push was sent.
- Isolated desktop browser checks passed twice: suppression/no request, enabled synthetic request, truthful pending delivery, cooldown, unknown refusal, expired-link screen and earlier field workflow checks. Synthetic browser APIs are distinct from real staging journal evidence; neither proves physical-device or actual-mailbox acceptance.
- Eighteen secret/staging configuration tests passed. Source/index scans precede the exact local checkpoint commit.

Initial verification found an Array.at project-target mismatch, a controller-test ESM import requiring the existing verifier mock, and a synchronous provider test double that did not match the SDK's asynchronous contract. Corrected and rerun successfully; no dependency or TypeScript-target workaround.

## Operator activation and remaining gates

Latest continuation: staging defaults to suppressed email and now has a controlled allowlist exception requiring explicit enablement, provider verification and up to five exact approved mailboxes; see [controlled staging activation](FAST_COLLECTION_WORKFLOW.md). Elsewhere delivery defaults to disabled, requires that flag and an exact CORS origin (HTTPS in production). The operator must approve and verify sender/provider settings, `/update-password` redirect allowlist, inbox receipt, expired-link behavior and recipient password/MFA/assignment admission before enabling delivery. This run does not enable settings or activate real recipients.

Unknown attempts cannot be resent through this UI. Preserve evidence, review provider outcome and coordinate any reconciliation with paused account-email mutations. Never blindly clear markers, change confirmation, adopt identities or recreate staff. Independent SQL attempt/completion history, receipts/webhooks, monitoring and an audited reconciliation tool remain broader backlog 18/20 work. The bounded provider journal supports safe interruption/restart; it is not an immutable delivery ledger or completed activation evidence. Financial records, payment/outbox identifiers and native deferral remain intact. Manual testing is optional feedback; physical-device acceptance remains separate.

## Narrow staging reconciliation — 15 October 2026

1. Access: an internal operator method, with no HTTP endpoint, restricted to staging while email delivery is disabled. Normal account setup retains current authentication and MFA guards.
2. Modification: only the latest unknown invitation for an active same-tenant staff identity, reviewed by the current active organization administrator. Original provider journal and identity remain unchanged.
3. Forgery: an exact attempt identifier and bounded evidence reference bind review to the existing record. The trusted operator must independently observe a pre-delivery SMTP authentication rejection; a client cannot submit such evidence.
4. Malicious client: no client reconciliation route; public status derives from a committed tenant audit event matching the exact latest attempt. Provider confirmation or send timestamps prohibit reconciliation.
5. Database: existing restricted tenant transaction and indexed audit scope; no grants or schema changes. A committed audit resolution is required before retry readiness.
6. Secrets: evidence is a non-secret reference to reviewed provider diagnostics; no SMTP credentials, raw provider logs or email links are stored or returned.
7. Expiry: reconciliation grants no login, confirmation, password, MFA or assignment privileges. New sends still require ordinary account setup authorization and cooldown.
8. Concurrency: the same ordered actor/target locks serialize review and requests. Duplicate/stale reviews fail; the original unknown record remains, and a resolution matches only that attempt. A subsequent attempt starts unknown again.
9. External failure: provider lookup failure blocks review; audit failure rolls back resolution and blocks retry. Review never sends email. A fresh explicitly authorized request is separate, with the existing durable pre-send marker.

This narrowly handles a verified rejection before provider invitation/send state was recorded. It cannot resolve recovery attempts, acknowledged requests, ambiguous failures or successful sends. Independent immutable delivery monitoring remains broader backlog work.

The resolution is stored as `staff.accountSetup.rejected` in the existing tenant audit table, bound to the latest attempt identifier. It is separate from the preserved provider journal. A fresh request uses the existing journal/send mechanism and cannot inherit a previous attempt's review. Verification and the two real rejected sends are recorded in the latest release checkpoint; no actual delivery is claimed.

## Staging browser-target correction — design

1. Access: local staging operator build only; existing user/MFA admission unchanged.
2. Modification: compiled public browser settings and truthful recovery acknowledgement; no account or financial mutations.
3. Forgery: staging mode requires the isolated launcher environment; launcher validates the fixed project and public-key role.
4. Malicious client: public settings grant no server privileges; normal tenant/current actor/MFA checks remain authoritative.
5. Database: build receives no database connections or operator/runtime credentials.
6. Secrets: only the three approved public browser settings enter build; secret/provider values are excluded. Artifact verification prints booleans/status only.
7. Expiry: a rebuild cannot restore an expired or wrong-project session; recovery still requires a new valid provider link.
8. Concurrency: builds are serialized and type checking completes before asset replacement; no automatic email requests.
9. Failure: staging mode without supplied isolated settings fails before compiling; build/check failure is reported rather than claiming readiness. Inbox delivery is not inferred from request acknowledgement.
