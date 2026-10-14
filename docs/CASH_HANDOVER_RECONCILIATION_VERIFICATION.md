# Cash handover reconciliation — 14 October 2026

## Result and accounting basis

The existing carry-forward calculation and inactive-staff inclusion were preserved. The report now explains net cash collected, verified handovers, unverified/disputed handovers and dated reversal activity, with visible date filters and failure states. English/Hindi navigation/title/action labels call this **Cash Handovers**, retaining database names and permissions.

For each original collector:

- Opening = earlier cash receipts currently recorded/verified − earlier handovers currently verified.
- Period movement = selected-period cash receipts currently recorded/verified − selected-period handovers currently verified.
- Closing = opening + movement. Negative balances remain visible for investigation.
- Unverified/disputed amounts include all handovers with business dates through the selected end date, including carry-forward. Neither reduces the verified ledger balance.
- `totalReversed` describes excluded receipts whose original collection business date falls in the selected period. It is **not** deducted a second time.
- `reversalsRecordedInPeriod` describes cash reversal events with saved timestamps falling in that period in Asia/Kolkata, regardless of the original receipt date. Missing legacy reversal timestamps cannot be reconstructed; this field counts dated events only.

The basis remains `current_record_status_by_business_date`: this is a corrected ledger comparison, not a historical status snapshot or proof of physical cash/refunds. A later reversal can change an earlier opening/closing balance. Current staff branch membership determines manager scope; historical branch attribution is not invented. Zero closing alone does not resolve pending/disputed handovers. Physical custody, refunds, approved opening migration and accountant/operator acceptance retain their separate policy/source-evidence gates. The existing `discrepancy` review state is preserved; no new rejection/refund or money-write rule was introduced.

## Security and failure review

1. **Access:** existing JWT/session/MFA guards remain authoritative. Current active staff/role is reread and SHARE-locked inside report/list transactions; agents cannot obtain management reconciliation by supplying an old administrator role.
2. **Modification:** the report is read-only. Existing independently verified handover creation/review and transactional audits remain unchanged.
3. **Forgery:** organization identity is checked; staff IDs used for financial grouping come from the scoped staff population. A forged agent list filter is overridden for agents.
4. **Malicious clients:** API authority remains separate from buttons. Backend date/order checks remain; monetary aggregates must be finite, nonnegative and exact to two decimals, with safe numeric bounds. Negative calculated balances are valid evidence, not invalid input.
5. **Direct database:** business calls use the actual restricted runtime/RLS connection. Operator credentials are confined to fresh synthetic fixture setup/cleanup. No schema/migration or existing records changed.
6. **Secrets:** verification prints fixed checkpoint/categories only. Ignored journals contain generated fixture organization IDs and a public project reference. Browser tests use dummy sessions and synthetic intercepted responses; no real provider session/PII is captured.
7. **Expiry:** inactive/demoted callers fail current checks; session guards are retained. Existing paid/reviewed records remain attributable to inactive staff.
8. **Concurrency:** seven grouped financial queries replace four queries per staff and share RepeatableRead. Current-actor SHARE locks retain permission serialization. Existing pending-row locks admit one review, and financial changes/audits remain atomic. A controlled two-client staging test proves report snapshot consistency during verification.
9. **Failure:** failed required audits roll back review. Frontend failures are explicit and are not rendered as an empty handover list or zero report. Fixtures are removed by their generated organization IDs, absence is checked and cleanup/shutdown failures retain attention state.

## Verification

Backend **540 tests / 43 suites**, including **15 cash-handover tests**, passed. The first full-suite attempt was blocked only at localhost HTTP sockets by the execution sandbox; the complete rerun with socket access passed. Web **83 tests / 10 files**, both builds, focused backend lint, web lint and **33 package/secret/staging tests** passed. Existing five web lint warnings and the large-bundle warning remain.

`check-staging-cash-reconciliation.mjs` exercised compiled services with two restricted runtime clients and disposable staging organizations. It passed:

| Case | Observed result |
| --- | --- |
| Prior cash 100 / verified handover 50; current cash 40 / partial verified handover 25 | Opening 50; closing 65 |
| Noncash receipt 900; future verified handover 999 | Neither changes the selected day's cash balance |
| Earlier pending 15 / current disputed 8 | Shown separately; no reduction of closing |
| Inactive collector with prior cash 70 / verified handover 20 | Included with inactive flag and closing 50; independent review still works |
| Non-agent authorized collector | Included from saved contribution history |
| Concurrent independent reviewers of a pending 9 handover | One success, one denial, one durable review audit |
| Required audit failure during review of 12 | Handover remains pending; no review audit commits |
| Reversal today of the prior 100 receipt after handover | Corrected prior-day closing −50; current closing −44 after the additional verified 9; reversal activity 100 is not subtracted twice |
| Another client verifies the pending 12 while a report is paused | Original report retains closing −44/pending 27; next report returns closing −56/pending 15 |
| Reversal timestamps before/exactly at/after Indian boundaries | Only the in-period amount 7 appears in activity; all 23 originally dated in the period remain excluded receipts |
| Branch change, demotion, deactivation, foreign tenant and forged agent filter | Current scope applied or access denied; no foreign rows |

Both synthetic organizations and their records were removed, absence verified, and the live script exited successfully. No existing development/staging business data or provider identities were changed.

Actual isolated desktop Chrome **155.0.8059.79** UI checks passed through `check-cash-reconciliation-browser.mjs`: amounts/inactive marker, self-review hiding, 0.01 handover submission, date parameters/invalid range, report/list failures, empty scoped report and accountant/agent controls. Its API/provider responses are synthetic and service-worker interception is bypassed intentionally; it is not a live browser-authentication or physical-device study. The screenshot was visually checked and is retained only in ignored `.recovery`.

The existing desktop recovery harness independently passed offline cold start, account switching, full restart, explicit service-worker upgrade and synthetic storage loss. The normal staging web build was restored afterward, checked for the intended public staging configuration, absence of the dummy browser key and recognized credential content. Android/iOS installed-PWA/device-loss/eviction and operator-MFA exercises remain external acceptance evidence.
