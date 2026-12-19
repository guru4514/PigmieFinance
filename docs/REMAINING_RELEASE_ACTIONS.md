# Remaining release actions — 14 October 2026

The runtime-isolation implementation is complete in the configured development and staging databases. This inventory distinguishes remaining executable engineering work from external evidence. It does not approve production or claim that the improvement plan's product and pilot backlog is complete.

## Verified inventory boundary

Backlog 14's core web increment is now verified as described in
[offline field evidence](OFFLINE_FIELD_WORK_VERIFICATION.md): prepared assigned
data, bounded local capture, readiness and retained conflicts preserve server
authorization and existing payment IDs. Physical installed-PWA, eviction/device
loss and operator acceptance remain open; native work remains deferred.

Read-only inspection of tracked workflows, application configuration code and the two ignored API configuration files produced **presence flags only**. Both local API configurations contain `RUNTIME_DATABASE_URL`; neither contains any of the six off-site retrieval settings listed below. No credential values, application rows, provider responses or connection URLs were printed. Remote deployment and GitHub secret stores were not inspected, so local absence is not evidence of remote absence.

The repository contains API/web/secret-check CI and an encrypted database-to-R2 backup workflow. No tracked hosting manifest, container build or known hosted API/web destination was found in the inspected repository. Supabase staging is a hosted database/Auth/Storage project; its existence does not establish a hosted application deployment.

## Execution order and completion evidence

| Order | Work | Can complete with current facilities? | Evidence required to close |
| --- | --- | --- | --- |
| 1 | Deployment configuration and artifact safeguards | Code, documentation and local artifact checks: yes. Actual hosted rollout: destination/secret-store access not established. | Production origin validation; compiled artifact contains the CA certificate; runtime process receives no operator database credentials; hosted restart accepts the restricted role and passes authenticated tenant/MFA smoke checks. |
| 2 | CI and supported dependency review | Workflow fixes and exact dependency audit: yes. Unsupported vendor fixes cannot be fabricated. | CI triggers for its own configuration; build/test/security checks run for the intended branch/PR; fresh advisory assessment of the deployment graph; supported fixes pass compatibility checks or a documented release risk decision remains open. |
| 3 | Historical financial source reconciliation | Read-only classification: implemented. Repair: source facts missing. | Opening terms, schedule/collection/amendment/closure evidence reconciled per loan; reviewed repair preserves evidence and audit. Synthetic status does not justify invented balances. |
| 4 | Android/iOS and operator recovery acceptance | Desktop harness and staging API: available. Physical devices and authenticator/operator exercise: not established. | Device/browser/OS and build recorded; cold start, process death, interrupted evidence, account switching, upgrade, quota/eviction and MFA recovery pass with synthetic cleanup. |
| 5 | Independent off-site and key recovery | Export/authentication/local restore tools: available. External object/credentials and independent escrow: unavailable locally. | Separate retrieval of a selected uploaded encrypted object; matching key obtained independently; authenticated isolated restore and PII decryption; exact data/catalog comparison. |
| 6 | Complete hosted platform restore | Reader/local PostgreSQL rehearsal: available. Separate hosted recovery destination/provider inventory: not established. | Destination ownership/ACL/RLS, private blob hashes/access, fresh Auth sign-in/MFA/revocation, redirects/delivery/settings and matching PII key verified together. |
| 7 | Pilot/product backlog | Engineering preparation: possible. Business interviews/acceptance and operating policy require actual participants/evidence. | Selected lender profile, accountant-approved reports/opening balances, support/incident responsibilities, operational/legal agreements and measured pilot acceptance. |

## Concrete local actions

Backlog-13 continuation: [authoritative loan preview](AUTHORITATIVE_LOAN_PREVIEW_VERIFICATION.md) now shares locked current permissions/product admission and server schedule generation with creation/disbursement. Reviewed submissions reject changed terms, estimated dates remain distinct from final saved schedules, and desktop/mobile calculator links were removed after integration passed. The named service/staging/browser parity and race checks passed; original records, fee gates and calculator code were preserved. This adds no hosted, physical-device, business-policy or recovery acceptance evidence.

Latest continuation closes the local Node 22 clean-installation gap: the exact production graph, fresh generated client and final compiled runtime probe pass; CI performs that rehearsal. Remote Linux CI/hosted rollout remain unverified. Fresh API/web audits and unchanged vendor pins are recorded in [production verification](PRODUCTION_INSTALL_VERIFICATION_2026-10-14.md). The [cash-handover increment](CASH_HANDOVER_RECONCILIATION_VERIFICATION.md) verifies named carry-forward/inactive/partial/reversal/snapshot/scope cases, preserving physical-custody/refund/opening-policy and historical source limits. Existing desktop recovery passed again and normal staging web output was restored. No hosting destination or external recovery facility was guessed.

Previous package-only continuation: action 2 had a passing local isolated npm-package probe and 14 focused regressions. The preserved-installation limitation has since been addressed by the separate fresh rehearsal above. Production origin validation and API/web workflow/lint corrections in actions 1/3 were completed in the preceding report/scheduled-operation checkpoint; the older inspection descriptions below are historical findings, not newly discovered defects.

1. Validate production configuration before bootstrap. Require an explicit permitted frontend origin; do not treat wildcard/default localhost as a production origin. Keep development/staging loopback use supported. Errors must omit configured values.
2. Verify a clean compiled API artifact includes `prisma/supabase-ca.crt`, generated Prisma client and the files needed by the runtime. The certificate is public; database credentials are not build assets. The runtime CA path is resolved relative to compiled code, so copying `dist` alone is insufficient without verifying the remaining runtime files.
3. Review CI coverage. At inspection, API CI filters only `pigmie-api/**`, excluding changes to `.github/workflows/ci-api.yml`; both application jobs build/test but do not run lint. Secret checks are a separate workflow. Confirm desired branch protection and workflow results remotely before claiming that CI gates publication. Do not use the API's autofix lint command as an unexplained CI mutation.
4. Reassess dependencies using the exact current lockfiles and deployment installation. The 13 October assessment reports four underlying backend advisories across three packages and zero web findings. Those are dated evidence, not a current registry result. Do not force a Prisma/Jest downgrade or major override simply to reduce audit counts.
5. Re-run the existing desktop browser recovery harness after relevant frontend changes and rebuild normal staging output afterward: the harness uses dummy public configuration. Retain the boundary between desktop-browser proof and physical-device acceptance.
6. Keep current financial admission safeguards. The preserved development inventory has 13 incomplete and 12 inconsistent loans; an absence of real customer data permits synthetic tests, not unrecorded reconstruction of missing historical facts.

These actions need no password in chat, hardcoded key or credential-bearing temporary file.

## Hosted rollout checklist

Identify the actual application destination and deployment mechanism before any remote change. Configure `RUNTIME_DATABASE_URL`, `SUPABASE_URL`, backend secret API key, matching PII encryption key, explicit frontend origin and runtime port through that destination's secret/settings store. Do not supply migration/operator `DATABASE_URL` or `DIRECT_URL` to the application process. Keep migrations in a separate reviewed operator job.

For non-staging production (`NODE_ENV=production`, `APP_ENV` unset or non-`staging`), also configure `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (plus optional `VAPID_SUBJECT`) in the backend secret store: `NotificationsService` fails closed at startup (`VAPID keys must be configured in production`) if either VAPID key is omitted. When SMS or email delivery is enabled in production, supply `SMS_PROVIDER` (`msg91` or `twilio`), `SMS_API_KEY`, `SMS_SENDER_ID` (and `TWILIO_SID`/`TWILIO_NUMBER` for Twilio), plus `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`; unconfigured production SMS (`console`/unset) and missing `SMTP_HOST` fail closed rather than simulating mock delivery.

Use the public publishable key and intended API origin for the web build. Never pass backend credentials to Vite. Confirm provider redirect allowlists, safe delivery destinations, private buckets and the selected environment before restart. Preserve the preceding deployment for rollback; do not blindly replay the already-applied one-shot migration tools.

Accept rollout only after the compiled API verifies its actual runtime login, unscoped/cross-tenant denial is demonstrated, authenticated MFA/session revocation behaves correctly and synthetic operation cleanup is verified. Local migration/startup evidence does not establish those hosted outcomes.

## External recovery prerequisites and existing commands

The absent local retrieval settings are `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `BACKUP_ENCRYPTION_KEY` and `BACKUP_OBJECT_KEY`. Use a separate read-only retriever and independently escrowed matching encryption/PII keys; a key beside a local archive does not prove escrow.

Once those approved facilities are available, run from `pigmie-api`:

```text
npx ts-node scripts/verify-offsite-backup.ts --retain-encrypted
```

This verifies external retrieval/authentication and archive parsing, **not** a database or full platform restore. Follow the documented isolated restore and hosted recovery procedures in [platform recovery verification](PLATFORM_RECOVERY_VERIFICATION.md). Current retrieval bounds are 256 MiB; larger production archives require separately reviewed tooling. Do not solve missing facilities by writing plaintext dumps, guessing credentials, provisioning paid services or restoring provider-managed schemas into the current projects.

The scheduled GitHub backup workflow already exists, but successful remote execution, retained object durability, independent retrieval and key access still require actual evidence. It exports database schemas; Storage object bytes and provider settings remain separate recovery assets. Use the platform bundle tools for the documented database/blob consistency checks, preserving their non-atomic snapshot limitation.

## Credential history and provider policy

Current credential scans and independently verified old credential revocation do not remove the historical secret-bearing `envs.txt` blob. Complete cleanup in a separate isolated mirror only after identifying remote branches/tags and coordinating collaborator/cache handling. Compare retained source trees and scan the rewritten history before any remote replacement. No force push or coordinated maintenance window is implied by this inventory.

Provider-created future public tables remain a separate settings concern: migration 0008 hardened existing business grants and postgres/public defaults; provider-owned defaults were deliberately preserved. Verify effective browser rights whenever another role creates a table. Do not casually mutate provider roles or mistake schema USAGE for application-table access.

## Exact documentation corrections to integrate

The newest runtime records take precedence; older evidence should be dated or labelled historical rather than silently erased.

- `RELEASE_CHECKPOINT.md`: its opening 0009/runtime paragraph is current. The older “next dependent security package” paragraph and release-work item 1 still describe runtime least privilege as unresolved. Replace the current open item with hosted runtime rollout plus remaining per-record/service/assignment/timeout review; label the pre-0009 description historical. The older “four high” wording should reference the dated dependency assessment's four distinct advisories instead of conflating advisory count with graph entries.
- `STAGING_SETUP.md`: update the current status from the historical four/nine/ten-migration checkpoints to eleven migrations (`0001_init` through `0011_approval_and_query_indexes`), document neutralized `DOTENV_CONFIG_PATH` on `staging.mjs start`, and update runtime connection instructions from `DATABASE_URL` to `RUNTIME_DATABASE_URL`. Operator URLs remain maintenance-only. Keep original four-migration evidence explicitly historical.
- `OPERATIONAL_GATE_VERIFICATION.md`: label its operator-login inventory and dependent-runtime section as pre-0009 findings, linking to the completed runtime rollout. Confirm the inspector now distinguishes the configured runtime connection from maintenance credentials before advertising it as a current runtime check.
- `DEVICE_AND_PLATFORM_RECOVERY_MATRIX.md`: update desktop cold-start, restart, account-switch and service-worker-upgrade entries to reflect the actual desktop Chromium evidence; retain physical Android/iOS and eviction gaps. Record the synthetic 67-byte private PNG/local restore proof, retaining hosted destination/ACL/provider boundaries.
- `PIGMIE_FINANCE_IMPROVEMENT_PLAN.md`: retain the current implementation update that backlog 10 is implemented and distinguish the external rollout/evidence gates from the wider pilot backlog. Older assessment paragraphs must not be read as the latest schema/runtime status.

No remote mutation, database mutation, Git history change or credential write was performed in this inventory. Completing the local actions makes the outstanding gates precise and executable; it does not substitute for the missing physical, business or external-provider evidence.
