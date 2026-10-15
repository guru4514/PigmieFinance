# GitHub backup and R2 audit — 15 October 2026

## Conclusion

The GitHub Database Backup workflow is **not verified fixed**. Fresh public metadata shows `disabled_manually`, 25 runs inspected, zero successful runs, and latest run 34074929072 failed at commit 88d7518. No workflow was triggered, code pushed, subscription activated, secret entered or backup uploaded during this audit. The user declined R2 activation; it remains off.

## 1. Actual signed-in R2 status

The signed-in account's R2 overview redirects to its `/r2/plans` page with “Get started with R2” and “Add R2 subscription to my account.” It offers $0 due now within free allowances but automatically renewing, usage-based billing. This is an activation page, not an existing bucket inventory. It was not submitted. No other account was assumed equivalent or inspected as a substitute.

## 2. Exact workflow error and local verification

The last [failed job](https://github.com/guru4514/PigmieFinance/actions/runs/34074929072/job/101599066351) failed in **Dump Database** with `pg_dump: error: too many command-line arguments`. Encryption and R2 upload were skipped. Its workflow at 88d7518 directly expands unquoted GitHub secrets into `pg_dump -h ... -U ... -d ... -F c ...`. Missing values yield malformed options; the current repository/environment secret inventory is empty. Present-day absence does not independently prove what secrets existed on 7 September.

An isolated local regression reproduced the old malformed-argument failure using the actual PostgreSQL binary. The current writer's exact `--no-password --format=custom` argument form and `backupProcessEnvironment` produced a real custom archive from a disposable local fixture, accepted by `pg_restore --list`. The fixture was stopped/removed. The real writer rejected missing configuration before starting an upload. No source database or R2 request was used. The loopback fixture used explicit test-only unencrypted transport; the production helper was separately asserted to retain `verify-full` TLS. This proves the original argument-handling defect is addressed locally, not that the entire hosted backup workflow or restoration has passed.

## 3. Committed versus pushed

Fresh `git fetch origin` and ancestry checks establish:

| Change | Local committed | Remote feature branch | Remote main |
|---|---|---|---|
| cbe39f7: credentials/connection options moved out of dump arguments | Yes | Yes | No |
| 076c40e: authenticated archive/restore hardening | Yes | Yes | No |
| eb77fd2: bounded cancellation, uncertain-object preservation, unique run keys | Yes | No | No |
| aac889e: latest operational monitor/recovery controls | Yes | No | No |

Remote `codex/four-priority-stabilization` is a6309b7; remote `main` is 0603dcd. The last failed backup ran older main commit 88d7518, and main still contains the old inline dump workflow. Earlier blanket statements that the argument fix was entirely unpushed were incomplete: it is pushed on the feature branch, but not integrated into the scheduled workflow's main branch. The newest hardening remains local. No new publication was authorized or performed by this audit.

## 4. Missing Actions secrets — names only

The signed-in repository settings again report no repository or environment Actions secrets. These are all secret references in the current local workflows; ordinary API/web CI does not require R2 secrets.

| Name | Needed for the configured R2 backup workflow |
|---|---|
| DB_HOST | Required |
| DB_USER | Required |
| DB_PASSWORD | Required |
| DB_NAME | Required |
| BACKUP_ENCRYPTION_KEY | Required; matching independent custody also needed for recovery |
| R2_ACCOUNT_ID | Required for this destination |
| R2_ACCESS_KEY_ID | Required for this destination |
| R2_SECRET_ACCESS_KEY | Required for this destination |
| R2_BUCKET_NAME | Required for this destination |
| DB_PORT | Referenced but optional in current writer; defaults to 5432 |

No secret values were retrieved, exposed, reconstructed or entered. GitHub secrets are write-only; the inventory verifies names/absence, not values.

## 5. Non-R2 test results

| Check | Result |
|---|---|
| Backend Jest regression suite | **665 passed / 54 suites** |
| Web Vitest suite | **142 passed / 16 files** |
| All current standalone Node script tests, including four new history-verifier cases | **49 passed** |
| API build | Passed |
| Normal isolated staging web type-check/build | Passed; existing bundle/dynamic-import warnings |
| Runtime package verification via its required npm command | Passed |
| Actual clean Node 22 production-only installation/client/package rehearsal | Passed; this does not mean dependency advisories are cleared |
| Original dump-command reproduction and corrected real archive | Passed; no R2 |
| Eight desktop synthetic browser checks | Passed after recovery rerun; no physical-device claim |
| Live staging finance, cash reconciliation, report scope, scheduled jobs, loan products, loan preview, private storage policies, MFA, provisioning and platform recovery | Passed with scoped synthetic cleanup/rollback |
| Read-only staging financial reconstruction | Passed: four consistent loans |
| Legacy API end-to-end Jest entry point | **Failed before execution: ESM/transform configuration** |
| Full API lint, without auto-fixing unrelated files | **Failed: 113 errors and three warnings**; 82 errors are formatting, with typed-safety/unused-variable/parser issues also present |
| Web lint | Passed with five existing warnings |
| Full live runtime-isolation verifier | **Blocked at exact migration checksum preflight**; independent runtime-role checks passed |
| Read-only development financial reconstruction | **Not verified**: 13 incomplete and 12 inconsistent historical loans, zero orphan rows; missing historical contracts/components and schedule contradictions retained |

Initial invocation failures and reruns are distinguished: the package verifier initially failed because the audit bypassed its required npm entry point; the correct command passed. MFA initially had no local staging API; the owned API was restarted on its unused port and MFA passed with its synthetic provider account removed. The storage verifier expected a PostgreSQL `name[]` to arrive as a JavaScript array; casting it to `text[]` fixes representation while retaining restrictive-policy/browser-denial checks. The older browser recovery verifier now keeps builds and service-worker upgrade files inside its disposable profile instead of overwriting served staging assets; its full restart/recovery check passed. The normal staging web build was restored afterward.

The runtime verifier was pinned to nine migrations. It now has a separate current-chain verifier requiring exact names/checksums and completed/non-rolled-back state for all current migrations, while leaving the old 0009 deployment preflight unchanged. Four tests reject changed checksums, missing/extra rows and unfinished/rolled-back migrations. Actual staging has ten completed migrations, but eight raw checksum mismatches. Seven match LF-normalized local files; 0006 does not match the tested LF or CRLF variants. No migration file, checksum, SQL history or financial record was rewritten to pass verification. This needs explicit investigation before release.

Historical migration replay scripts requiring an empty or pre-0004/pre-0005 database were not run against the populated current source or made to pass by resetting it. Actual R2 upload/retrieval/billing, hosted failover and physical-device checks were not run. The independent monitor's missing-off-site condition is an unmet operational gate, not a passing backup test. Thus this audit does not claim that every check is green.

## 6. Is R2 essential?

**R2 is not a requirement for the running web application.** Runtime source/configuration uses Supabase for PostgreSQL, Auth and private evidence Storage; it does not require R2 environment variables. R2 is the chosen external destination for the optional-to-runtime backup tooling. Actual MFA, financial and private-storage checks ran without R2. A validated independent backup/recovery process is still a production-readiness requirement; R2 specifically can be replaced only through an approved, separately implemented and verified destination. No alternative billable service was activated.

## 7. Requirements for successful deployment

1. Resolve or explicitly review the migration checksum discrepancy; repair the legacy end-to-end test configuration and outstanding API lint issues. Preserve historical development evidence and obtain authorized reconciliation rather than inventing missing source facts.
2. Review/promote the intended code to the actual deployment branch and run CI on that exact revision. Existing older green API/web runs do not prove current local changes or the backup job passed. This audit does not authorize a push/merge/deploy.
3. Select and verify an API/web hosting target with HTTPS, restricted runtime database credentials, Supabase project/service configuration, matching PII key, explicit HTTPS CORS origin, public web/API targets and configured Auth redirects/MFA/private Storage. Local staging ports are not hosted deployment evidence. Existing CI builds/tests are not a hosting deployment pipeline.
4. For the current R2 backup design: obtain explicit activation/billing approval, create/verify private storage and scoped access, configure the required GitHub secret names, integrate the corrected workflow on its execution branch, then deliberately run it and verify success. Do not re-enable the old failed workflow while these gates are absent.
5. Verify independent retrieval with independently held matching archive/PII keys, exact recovery point and totals, retention/deletion protection, hosted Auth/Storage/ACL recovery and external monitor/alert delivery. An uploaded database archive alone does not cover Storage blobs or provider configuration. These backlog-17 gates remain open.

No successful GitHub backup workflow, production deployment, complete recovery, paid-service activation or backlog-17 completion is claimed.
