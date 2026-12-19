# Authoritative loan preview — 14 October 2026

Completed the requested backlog-13 increment from `fd0a074` on `codex/four-priority-stabilization`. Existing data, immutable contracts, migrations, calculator code and permission boundaries were preserved.

## Behavior and API contract

`POST /loans/preview` uses the same staff roles and customer record guard as application creation. Preview and creation now share the existing locked actor/customer/product resolution, product bounds and zero-fee admission. Both and final disbursement call `calculateLoanSchedule`, which delegates to the existing `generateSchedule` without introducing a new interest/date/rounding formula. Totals use exact Decimal accumulation; the browser checks response consistency rather than calculating repayment terms itself.

Preview accepts customer/product IDs, principal, installment count and a required `estimatedStartDate` in `YYYY-MM-DD`. It returns the scoped product's current rate/frequency, exact two-decimal summary, complete schedule, explicit estimated-date basis and a SHA-256 comparison fingerprint covering organization, inputs, financial product settings/bounds/fee configuration and the calculated rows/totals. No loan/schedule rows or notifications are written by preview.

The integrated application form requires a matching preview for the current inputs/account and sends its fingerprint with the estimated date. Creation recalculates and compares under the product SHARE lock before writing. Changed reviewed terms return 409; inactive products, newly invalid bounds and lost current permission fail their existing admission checks. The browser withdraws the preview after rejected submission and requires renewed review. Outdated in-flight replies and malformed/inconsistent summaries cannot enable submission, and there is no local calculator fallback.

For backward compatibility, existing API callers may omit **both** new fields and receive the usual server-calculated current-product application. If either reviewed field is supplied, its matching partner is required. The fingerprint is public comparison data, not an authorization grant, signed reservation, idempotency key or proof of human consent. The backend never accepts a client-supplied interest rate or loan total.

The estimate date is **not saved as the loan start date** and application creation still leaves repayment rows absent. Disbursement chooses the actual start date and generates final rows from the immutable saved loan contract. Identical dates/terms yield identical rows; a different actual start date changes due dates, while subsequent product edits do not replace the saved rate/frequency. Frontend default dates now use the existing Indian business-date convention instead of UTC midnight. No new holiday, fee, interest or approval policy was invented.

Desktop/sidebar and mobile More-menu calculator links were removed **after** the integrated browser flow passed. The existing calculator route and calculation/contract tests remain available for compatibility. Preview rows are paged in groups of 20 without truncating the API's supported schedule. Application controls distinguish estimated dates, first/last installment adjustments and later disbursement; uncertain creation responses direct users to check existing loans before retrying.

## Design and threat review

1. Access: retain staff JWT/session/MFA, role and customer record guards. Preview and creation share current locked actor/customer/product resolution; accountants cannot initiate applications/previews.
2. Modification: preview calculates without business writes. Creation retains immutable zero-fee snapshots; disbursement owns final start date and schedule rows.
3. Forgery: accept customer/product IDs, principal, installment count and estimated start date; read rates/frequency/bounds/fees from the scoped product. A preview fingerprint is a comparison guard, not an authorization token or client price.
4. Malicious clients: existing calculation validation, product bounds and zero-fee admission remain authoritative. Pair preview fingerprint/date on reviewed submissions and recalculate under locks before writing.
5. Database: reuse tenant transactions/RLS and actor/customer/product SHARE locks; no schema/history migration or operator fallback in application code.
6. Secrets: return only authorized product/calculation information; no extra customer contact/KYC details or provider/environment values. Synthetic verification uses scoped fixtures and fixed diagnostics.
7. Expiry: reread activation, current role and current customer assignment/branch. UI results are bound to the current form and account; no preview bypasses later revocation.
8. Concurrency: lock product updates against submission and compare recalculated inputs/terms/schedule with the reviewed fingerprint. Disbursement uses the saved loan contract even if the product changes afterward.
9. Failure: no local-formula fallback or stale result enables submission; rejected product changes require renewed review. Fixtures and browser profiles are isolated and cleanup verified. Preserve standalone calculation code/routes, removing navigation only after the integrated flow passes.

## Verification

- Backend: **562 tests / 44 suites** passed, including 20 new preview/service/DTO cases and two new guarded HTTP cases. Preview HTTP checks deny unavailable customers, accountants, first-factor and unauthenticated calls. DTO checks preserve inherited validation and reject forged pricing fields/date shortcuts.
- Service parity matrix: **288 combinations** across both interest types, all four frequencies, fractional/tiny principal, zero/fractional/high supported rates and 1/3/12/200 installments. Preview, pending application summaries and final persisted rows match for identical inputs; principal cents, zero fees, final adjustment and exact dates are retained. Explicit leap-year/month-end and different-disbursement-date cases passed.
- Web: **91 tests / 11 files** passed. The first concurrent run had a worker-start timeout and was not counted as a successful suite; `npm test -- --maxWorkers=1` passed completely without unhandled errors. Eight new contract tests reject stale inputs, incorrect totals/components/count/dates and HTML fallbacks, and verify Indian midnight.
- Backend/web builds, focused backend lint, web lint, isolated compiled runtime-package check and **33 package/secret/staging tests** passed. Five existing web warnings and the large-bundle warning remain. No dependencies/lockfiles changed or advisory gate was waived.

`check-staging-loan-preview.mjs` passed actual restricted PostgreSQL checks with two runtime clients and scoped operator fixtures:

| Case | Verified result |
| --- | --- |
| 16 real saved schedules: two interest types × four frequencies × zero/12.345% rates | Preview, application installment/total and every final saved component/amount/date match |
| Preview and pending application | Preview changes no loan/schedule counts; application start date remains null and no repayment rows exist |
| Changed product rate before submission | Old fingerprint rejected before any loan write; refreshed fingerprint accepted |
| Product change after application and different final start date | Saved rate/frequency and amounts preserved; final dates follow the actual start date |
| Product updater holds its lock before submission | Submission waits and then rejects the obsolete fingerprint; loan count unchanged |
| Submission holds its SHARE lock before product update | Updater waits; application commits its reviewed rate/total and later update affects future previews |
| Agent reassignment, foreign customer/product, another branch, accountant, inactive product/staff and demotion | Current scope or admission denial applied |

Both synthetic organizations and all fixture records were removed; absence and client shutdown were verified. Notifications were stubbed and synthetic customers had no delivery address. No existing business rows, provider identities or schema/history were changed.

Actual isolated desktop Chrome **155.0.8059.79** passed `check-loan-preview-browser.mjs`, before and after navigation removal: exact displayed server rows/remainder cents/leap dates, estimated-vs-final labels, input changes, product-conflict refresh, stale in-flight replies, inconsistent response denial and fingerprint/date submission without an actual `startDate`. Desktop/mobile-menu links are absent and the direct calculator route still works. The screenshot was visually inspected. This harness uses synthetic API/session responses and bypasses the service worker for interception; it is not live browser-authentication or a physical-device study.

The independent existing desktop recovery harness again passed offline cold start, account switching, full process restart, consented service-worker upgrade and synthetic storage loss. The normal staging build was restored afterward and checked for the intended public project, absence of the dummy browser key and recognized credential content.

Hosted rollout/remote CI, physical Android/iOS behavior, independent external recovery, approved business/fee/holiday/opening policies and source reconciliation retain their documented release gates. This increment does not complete the wider 24-item improvement plan or approve release.
