# Sign-in continuation — 14 October 2026

Continued from `bd5a5d2` after manual sign-in screenshots. Read-only public staging
settings confirmed Google disabled, email signup enabled, email confirmation
required. No provider configuration or user account was changed.

Google buttons now require an explicit enabled public capability; malformed or
unavailable settings cannot enable them. Signup without a session stays on the
confirmation step. Confirmed accounts can sign in and resume setup. Organization
submission requires the matching local email/session and binds the API request to
that account. A 401 returns to sign-in with the in-memory setup details preserved.
The public signup form stays mounted during account-cache clearing; private
workspace routes retain their loading gate and account cache deletion.

Threat review: (1) signup remains public but organization writes require the
existing authenticated unprovisioned identity; (2) no server permissions change;
(3) forged capability/session hints grant no API access; (4) server DTO/identity,
MFA, assignment and provisioning checks remain authoritative; (5) database roles
are unchanged; (6) capability settings contain no credentials, and form/password
data is not newly persisted; (7) absent/expired sessions cannot proceed silently;
(8) existing transactional provisioning protects concurrent/replayed requests;
(9) capability lookup fails closed and uncertain setup errors preserve local inputs.

Web **117 tests / 13 files**, lint (five existing warnings) and production type-
check/build passed. Isolated desktop browser mocks verified disabled Google,
signup without session, confirmed sign-in, preserved fields across account-cache
clearing and 401 recovery, with one successful synthetic provision. Provider calls
were simulated; no real user/email/organization was created by these tests. An
initial harness error was fixed by enabling its Page domain before installing
provider mocks; the second failure exposed the actual form-unmount issue, now
corrected. Normal staging output was restored afterward. Source/index credential
and whitespace checks precede the local save.

Manual testing is optional development feedback, not a blocker. Backlog 14's web
increment remains saved; physical field-device acceptance is still a release gate.
The next planned product increment is backlog 15 (recording, receipt clarity and
pilot language), with measured timing/language evidence distinguished from code.
Native work remains deferred. Google enablement needs actual provider/redirect
configuration; it was not fabricated or enabled here.
