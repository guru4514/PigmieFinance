# Migration history investigation — 15 October 2026

Continued from local checkpoint 16ed9ea on codex/four-priority-stabilization. The release history gate remains failed. No migration file, database history, financial record, permission or provider setting was changed.

## Read-only findings

Both development and staging contain the ten expected migration names, one completed/non-rolled-back row each, with no unexpected rows. Migrations 0001 and 0010 match current file bytes exactly. Migrations 0002–0005 and 0007–0009 match Prisma's line-ending compatibility rules. Migration 0006_immutable_loan_amendments matches neither exact bytes, supported line-ending variants nor legacy unpadded hexadecimal checksums.

The diagnostic follows [the checksum implementation at the installed Prisma engine revision](https://github.com/prisma/prisma-engines/blob/e922089b7d7502aff4249d5da3420f6fa55fc6ad/schema-engine/connectors/schema-connector/src/checksum.rs). Compatibility is reported separately from byte equality; the exact current-chain release gate is unchanged. Comments, whitespace other than the supported line-ending transformation, BOMs, missing/extra final newlines and SQL changes are not accepted as equivalent.

A fresh replay of the current 0006 SQL in a disposable PostgreSQL 17 cluster was compared with read-only snapshots of both existing environments. All compared groups match: ten columns, eight constraints, three indexes, one trigger and one function. The local cluster was stopped and removed. This establishes current object agreement, **not the bytes of the historically applied script**. It cannot authorize a checksum replacement.

A bounded read-only search of 1,463 candidate blobs in the local Git object database, including unreachable objects, found no matching original file. Additional tested BOM/final-newline/JSON representations did not recover a match. This was a local search, not proof that every remote archive or operator copy is exhausted. No Git garbage collection or object deletion was performed. Private catalog/search evidence remains ignored under .recovery; encrypted recovery archives and keys were retained.

## Repeatable check and limits

Run `node pigmie-api/scripts/check-migration-history.mjs --staging` or `--development` from the repository root. The existing validated operator configuration is reused; the query runs in a read-only repeatable-read transaction with a five-second statement timeout. Output contains known migration names, counts, completion flags and match categories, without connection values, checksum values or raw database errors. An exact mismatch returns a failing exit code even when it is Prisma-compatible. Unknown history names are counted without being printed.

Five new diagnostic tests cover exact/line-ending/legacy matching, SQL/comment/BOM/newline changes, duplicate/missing/unknown rows and unfinished/rolled-back history. All **54 standalone script tests** passed on the unrestricted local rerun. The first sandbox run passed 53 and failed the existing monitor restart test because Windows denied replacing its temporary state file; that restriction was not changed or suppressed. The focused nine diagnostic/current-history tests, API build, focused formatting and working-file secret scan also passed. Git-index credential inspection precedes the exact local commit. Prior broader test evidence remains in GITHUB_BACKUP_R2_AUDIT_2026-10-15.md; this increment does not rerun or claim to repair its legacy end-to-end/lint failures.

## Next safe action

Recover the original applied 0006 script from independently retained deployment/source evidence and verify its exact checksum before proposing a source restoration. If unavailable, any baseline adoption must be separately reviewed, preserve the original history/evidence and be described honestly as adoption. Matching current objects alone must not silently turn this gate green. Do not reapply old SQL to populated sources, rewrite history or use migration resolution to hide the discrepancy.

Cloudflare's signed-in R2 page was rechecked and still offers Add R2 subscription; no subscription was activated. The user declined billing. Off-site retention/retrieval, independent key custody, external alert execution and hosted Auth/Storage recovery remain backlog-17 gates. No new GitHub push, workflow trigger, secret entry, paid service or deployment occurred; a successful backup workflow is still unverified.
