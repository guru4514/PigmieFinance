# Field workflow review — 14 October 2026

User screenshots prompted a separate correctness increment before backlog 15.
Confirmed gaps: branch array/paginated mismatch in staff/customer forms; missing
navigation translations; unsupported branch isActive update; staging invitations
suppressed but success unqualified; duplicate provider identity maps to 500;
collections/branch request failures can appear as empty lists. The screenshot loan
was inspected read-only by its shown ID prefix: active, unassigned, start 14 October,
156 installments, first due 15 October, zero eligible installments on 14 October.
Its schedule and assignment must not be rewritten to make today's list populated.

Threat design before edits: (1) keep staff MFA and current tenant/actor checks;
(2) branch mutation remains administrator-only and row-locked, including revival;
(3) forged branch/query/identity identifiers cannot broaden scope;
(4) server DTOs remain strict and provider conflicts grant no identity adoption;
(5) preserve runtime RLS and existing records, with synthetic fixture-only mutations;
(6) disclose no provider payload, password, invite link or other-tenant account data;
(7) expired/revoked sessions remain denied, with visible request failure;
(8) preserve provisioning lock/cleanup ownership and server uniqueness on concurrent
create, return safe conflict rather than creating another staff member;
(9) distinguish account creation from invitation delivery and failures from zero
results. Do not send actual invitations or enable provider/mail settings implicitly.

## Implemented corrections

- Shared validated branch-array contract is used by staff, customer and branch
  pages. Read failures are visible and block dependent submissions. Administrators
  can include inactive branches for management; ordinary assignment options remain
  active-only. Inactive management reads and branch revival still require the
  current locked administrator, with tenant predicates retained.
- Branch activation accepts actual JSON booleans, including false, and rejects
  strings despite global implicit conversion. Inactive rows can be revived without
  deletion. Unknown staff counts show a dash, not a fabricated zero.
- Provider duplicate email and database uniqueness conflicts become safe 409
  responses. Existing identities are not adopted, deleted or reinvited. A database
  failure still compensates only the account created by that attempt.
- Staff creation returns invitation `not_sent` with staging suppression, or
  `requested` in the existing non-staging path. Neither means delivered. The UI
  distinguishes them and does not encourage creating another account as recovery.
- Broader staff review corrected unsupported email/status mutation fields, added
  branch assignment to existing-staff profile/role dialogs, kept sign-in email
  read-only, used createdAt for joined date, kept failed role edits open, and made
  removal wording describe retained-history access deactivation accurately.
- Collection data is validated before display. HTTP/HTML/malformed failures are
  unavailable states, not empty portfolios. Date defaults use Indian business day.
  Empty due lists explain future installments and current assignment scope.
  Dashboard summary failure no longer spins indefinitely; due-list failure is
  distinct from no due rows. No financial due logic or source schedule was changed.
- Collection History, Cancel and Edit navigation translations are present in
  English/Hindi. Static navigation-key inspection found no remaining missing keys.

## Verification

Backend **574 tests / 44 suites**, web **122 tests / 14 files**, both builds, focused
backend lint and web lint passed (five existing web warnings). Actual restricted
staging verified duplicate creation preserves one staff/provider identity with
409, explicit suppressed delivery, branch deactivate/revive, denied manager
mutation/inactive read, existing provisioning/compensation/role races and cleanup.
The financial run verified active future-due exclusion before 15 October,
administrator visibility when due even without an assigned agent, agent exclusion
of that unassigned loan, plus existing exact replay, assignment races, audits,
private evidence and reconciliation. Only newly created fixture rows were changed
for those boundaries and restored before the other tests; fixture removal verified.
No actual invitation, SMS or push was sent by verification.

Isolated desktop browser responses were synthetic. Real dropdown/form/table
interaction verified branch options, navigation, suppressed-invitation messaging,
duplicate errors, existing staff branch editing with email absent from payload,
deactivation with only isActive, valid joined dates, branch revival and visible
HTTP/HTML failures. Harness fixes addressed keyboard dropdown opening, redundant
reload/context teardown and visually capitalized versus DOM status text; no
application admission checks were weakened. These are desktop evidence, not
physical-device acceptance. Normal staging build restored; only this chat's
verified staging API was restarted. Original screenshot staff/branch/loan records
were preserved. Source/index secret and whitespace checks precede local saving.

The initial combined web restoration failed with its details suppressed; a separate
complete type-check, build and artifact inspection passed, showing the expected
staging project, no dummy browser settings and no recognized credential content.
Local web returned 200 and the unauthenticated API returned 401 after its update.
This does not certify every remaining UI route: additional response-contract and
delivery/activation coverage remains planned beyond the corrected workflows.

## Remaining activation/delivery work and next priority

The missing invitation is a deliberate staging restriction, not evidence that
mail was delivered or that the agent can already sign in. A provider account
without completed activation/password setup is not a ready agent login. My earlier
manual agent-login guidance did not make that restriction clear. Do not recreate
the staff member, silently confirm an identity, return credential-bearing links,
adopt another account with the same email, or enable delivery merely to suppress
this warning.

Next operational priority is controlled existing-staff activation/invitation
recovery and durable delivery status (backlogs 18/20), with current administrator,
MFA, tenant and identity checks and explicit delivery authorization. Actual sender,
redirect/verification and receipt evidence are required before promising email
delivery; no provider settings were changed here. Pilot recording/language work
in backlog 15 can follow without depending on the user's manual testing.
Native remains deferred; hosted/physical/off-site/business acceptance remains open.
