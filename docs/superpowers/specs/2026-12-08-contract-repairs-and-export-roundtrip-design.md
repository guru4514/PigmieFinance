# Contract Repairs, Security Hygiene & Backlog 16 Export Round-Trip — Design Spec

Date: 2026-12-08  
Branch: `codex/four-priority-stabilization` (base commit `0b3a98c`)  
Status: Approved for planning and implementation

## 1. Goal & Scope

Repair verified API/UI contract mismatches, remove insecure client-side secret persistence, and complete Backlog 16's non-gated CSV export round-trip and single-transaction report snapshots without altering database schema, migrations (`0001–0010`), financial allocation/fee rules, or externally blocked Backlog 17/02/19/21–24 work.

### Out of Scope
- Financial opening-balance/schedule/allocation imports (gated on accountant-approved opening rules).
- Backlog 17 backup/R2/hosted recovery/alerts, Migration `0006` provenance, and historical 25 development loans.
- Backlog 15 full EN/HI translation pass across all remaining pages and Vite route chunk-splitting (queued as next increment).
- Backlog 20 durable email/SMS delivery ledger and Backlog 24 UPI/digital payment custody.

---

## 2. Backend Design (`pigmie-api`)

### 2.1 Single-Transaction Report Snapshots & Backlog 16 CSV Export Round-Trip
Files: `pigmie-api/src/modules/reports/reports.service.ts`, `pigmie-api/src/modules/reports/reports.controller.ts`, `pigmie-api/src/modules/reports/reports.service.spec.ts`

1. **Preserve `org_admin`-only export boundary**:
   - Keep `GET /reports/export` restricted to `@Roles('org_admin')` and `resolveStaff(tx, ...)` verifying `actor.role === 'org_admin'` inside the transaction per `docs/REMAINING_ACCESS_VERIFICATION.md`.
2. **Eliminate nested transactions in `exportData`**:
   - Extract `tx`-accepting internal helpers (`computePortfolioAtRisk(tx, organizationId, staff)`, `computeCollectionEfficiency(tx, organizationId, query, user)`, `computeAgentPerformance(tx, organizationId, user)`).
   - Run `exportData` in a single `this.tenantPrisma.run(organizationId, async (tx) => ..., { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })` so `par`, `efficiency`, `agents`, and record exports read a single consistent snapshot and hold one database connection.
3. **Round-trip `customers` CSV export**:
   - Expand `exportRecords('customers')` columns to:
     `id,customerCode,fullName,phone,email,address,branchId,assignedAgentId,kycStatus,isActive`
   - Explicitly select only those 10 safe fields in Prisma `findMany` (`orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]`). Never select or export `idProofType`, `idProofNumberEncrypted`, `dateOfBirth`, `gender`, `photoUrl`, `guarantorName`, `guarantorPhone`, `authUserId`, or `portalAccessEnabled`.
   - The 6 contact fields (`fullName`, `phone`, `email`, `address`, `branchId`, `assignedAgentId`) match `pigmie-api/src/modules/customers/contact-import.plan.ts` and `pigmie-web/src/features/customers/lib/contact-import.ts` header auto-mapping 1:1 and contain zero blocked financial header keywords.
   - Pass every exported cell through `csv()` / `sanitizeCsvField()` to preserve quote escaping and spreadsheet formula neutralization.
4. **Complete `loans` CSV export**:
   - Expand `exportRecords('loans')` columns to:
     `id,loanCode,customerId,loanProductId,principalAmount,interestType,interestRateAnnual,collectionFrequency,tenure,totalPayable,totalCollected,outstandingBalance,status,startDate,expectedEndDate,assignedAgentId`
   - Serialize money/rate `Decimal` fields with `.toString()` and dates as `YYYY-MM-DD` (empty string when null) through `csv()`.
5. **Preserve `collections` and `schedule` CSV exports**:
   - Retain existing `collections` and `schedule` headers and fields unchanged.

### 2.2 Server-Backed Search & KYC Filtering for Customer/Loan Lists
Files: `pigmie-api/src/modules/loans/dto/query-loan.dto.ts`, `pigmie-api/src/modules/loans/loans.service.ts`, `pigmie-api/src/modules/customers/dto/query-customer.dto.ts`, `pigmie-api/src/modules/customers/customers.service.ts`

1. **`QueryLoanDto` + `LoansService.findAll`**:
   - Add `@IsOptional() @IsString() @MaxLength(100) search?: string;` to `QueryLoanDto`.
   - When `query.search?.trim()` is non-empty, add `AND: [{ OR: [{ loanCode: { contains: term, mode: 'insensitive' } }, { customer: { fullName: { contains: term, mode: 'insensitive' } } }, { customer: { phone: { contains: term } } }] }]` alongside existing `organizationId`, `assignedAgentId`, and `customer: { branchId }` scoping predicates so branch/agent boundaries remain enforced.
2. **`QueryCustomerDto` + `CustomersService.findAll`**:
   - Add `@IsOptional() @IsEnum(KycStatus) kycStatus?: KycStatus;` to `QueryCustomerDto` and filter `where.kycStatus = query.kycStatus` when provided, preserving tenant/branch/agent scope.

---

## 3. Frontend Design (`pigmie-web`)

### 3.1 Settings Security Hygiene & Recovery Fixes
Files: `pigmie-web/src/features/settings/pages/settings-page.tsx`

- Remove all `localStorage` inputs and reads/writes for `sms_api_key`, `sms_sender_id`, `sms_provider`, and `notify_*` toggles.
- Replace the Notifications tab body with a clear read-only status notice explaining that Email/SMS providers are configured exclusively on the API server (and suppressed in staging), while retaining in-app notification visibility.
- Fix `handleResetPassword` `redirectTo` from `${window.location.origin}/login` to `${window.location.origin}/update-password`.
- Replace `"Session management coming soon."` with a working `"Sign out all sessions"` action calling `supabase.auth.signOut({ scope: 'global' })`, with explicit loading state, error toast, and redirect to `/login` on success.

### 3.2 Customer Portal Contract Alignment
Files: `pigmie-web/src/features/portal/lib/portal-contracts.ts`, `pigmie-web/src/features/portal/lib/portal-contracts.test.ts`, `pigmie-web/src/features/portal/hooks/use-portal.ts`, `pigmie-web/src/features/portal/pages/portal-dashboard-page.tsx`, `pigmie-web/src/features/portal/pages/portal-loan-detail-page.tsx`, `pigmie-web/src/shared/lib/api-client.ts`

- Keep backend `PortalController` / `PortalService` endpoints unchanged.
- Add typed contract schemas and pure summary builders in `portal-contracts.ts`:
  - `PortalDashboardPage` reads `/portal/me` (`fullName`, `phone`, `activeLoans`) and `/portal/loans` (`Loan[]` with `principalAmount`, `outstandingBalance`, `loanCode`, `status`, `loanProduct.name`), computing `totalDisbursed` (sum of `principalAmount` for `active`/`defaulted`/`closed` loans) and `totalOutstanding` (sum of `outstandingBalance` for `active`/`defaulted` loans) using `decimal.js` or integer paise math.
  - `PortalLoanDetailPage` reads `/portal/loans/:id`, `/portal/loans/:id/schedule`, and `/portal/loans/:id/collections`, displaying `principalAmount`, `interestRateAnnual`, `totalPayable`, `totalCollected` (verified from loan/non-reversed collections), `dueAmount`, `paidAmount`, and earliest unpaid/overdue `nextInstallment` (`dueAmount - paidAmount`).
  - Fix broken back link `/app/portal/dashboard` → `/portal/dashboard`.
  - Add server PDF loan statement download via `apiClient.portal.downloadLoanStatement(id)` (`/portal/loans/:id/statement`) with `toast` errors instead of `alert()`.
  - Remove the non-functional `"Pay Now via UPI"` button (Backlog 24 stays deferred).

### 3.3 Loan Products, Customer/Loan Details, Dashboard, Reports & Nav Alignment
Files:
- `pigmie-web/src/features/loan-products/hooks/use-loan-products.ts`, `pigmie-web/src/features/loan-products/pages/loan-products-page.tsx`
  - Update `LoanProduct` interface and UI to use `isActive: boolean` instead of `status`.
  - Format amounts in `₹` (`en-IN`) instead of `$`.
  - Format tenure limits using actual `collectionFrequency` units (`days`/`weeks`/`months` or `installments`).
  - Send `{ name, isActive }` on `PATCH /loan-products/:id` to match `UpdateLoanProductDto`.
  - Replace raw `Object.entries(product)` dump in Details dialog with explicit readable fields (including fee policy status).
- `pigmie-web/src/features/customers/pages/customer-detail-page.tsx`, `customers-list-page.tsx`, `loans-list-page.tsx`, `loans/lib/loan-detail-contract.ts`, `loans/pages/loan-detail-page.tsx`
  - Fix boolean `customer.isActive` badge (`Active`/`Inactive`) and replace `alert()` with `toast`.
  - Wire server-side debounced `search`, `page`/`totalPages` pagination, and `kycStatus` (customers) on list pages instead of slicing only the first 20 rows.
  - Fix `LoanDetailPage` to display `expectedEndDate`, derive Next Payment from `schedule` (`loan-detail-contract.ts`), keep `"Record Payment"` accessible on active/defaulted loans, and disable `"Share Receipt"` unless an actual non-reversed collection exists (never emit a `₹0` receipt from `nextPaymentAmount`).
- `pigmie-web/src/features/dashboard/pages/dashboard-page.tsx`
  - Enable `GET /audit-logs?limit=5` query **only** when `user?.userType === 'staff' && user.role === 'org_admin'` so non-admin roles stop issuing `403` requests; hide the Recent Activity panel for non-admin roles.
- `pigmie-web/src/features/reports/hooks/use-reports.ts`, `pigmie-web/src/features/reports/pages/reports-page.tsx`
  - Add `org_admin` CSV download options for `customers`, `loans`, `collections`, and `schedule` alongside `par`, `efficiency`, and `agents`.
- `pigmie-web/src/shared/components/layout/sidebar.tsx`, `pigmie-web/src/shared/components/layout/mobile-bottom-nav.tsx`
  - Align `Branches` and `Loan Products` navigation visibility with `pigmie-web/src/App.tsx` read permissions (`['org_admin', 'branch_manager', 'agent', 'accountant']`), keeping mutation buttons gated behind `RoleGate`.

---

## 4. Nine-Dimension Threat Review

1. **Access**: All API guards (`SupabaseAuthGuard`, `RolesGuard`, `RecordAccessGuard`) and `org_admin`-only `/reports/export` enforcement stay intact. Dashboard stops polling `/audit-logs` for unauthorized roles.
2. **Modification**: Only read/export projection, search filters, and UI/DTO alignment change. Financial postings, schedules, outbox IDs, and zero-fee rules are untouched.
3. **Forgery**: Customer portal summaries and loan next-payment/receipt shares derive strictly from server responses; non-reversed collection records are required before receipt sharing.
4. **Malicious client**: `QueryLoanDto`/`QueryCustomerDto` enforce string lengths and enum/UUID validation; `UpdateLoanProductDto` `forbidNonWhitelisted` continues rejecting unknown properties; CSV export preserves `sanitizeCsvField`.
5. **Direct database**: No schema changes or new grants; `exportData` uses one `RepeatableRead` `TenantPrismaService` transaction.
6. **Secrets**: Removes `localStorage` `sms_api_key` and `sms_sender_id` inputs; `customers` export explicitly excludes `idProofNumberEncrypted`, `idProofType`, and personal guarantor/DOB fields.
7. **Expiry**: Global sign-out (`scope: 'global'`) revokes refresh tokens via Supabase Auth; existing MFA/session checks remain enforced.
8. **Concurrency**: Removing nested `tenantPrisma.run` calls inside `exportData` eliminates multi-connection snapshot drift and pool contention during concurrent report exports.
9. **External failure**: CSV export/PDF download/portal/global sign-out failures display explicit `toast` or inline errors without faking success or mutating offline outbox state.

---

## 5. Verification Strategy

- **Backend**: Unit tests in `reports.service.spec.ts` (round-trip `customers`/`loans` columns, forbidden PII exclusion, single-tx snapshot, formula escaping), `loans` search/scope unit tests, `customers` kycStatus filter tests, full ESLint, `nest build`, and Jest suites.
- **Frontend**: Vitest tests for `portal-contracts.test.ts`, `loan-detail-contract.test.ts`, `loan-products-contract.test.ts` (or equivalent pure helpers), and a `customers` export CSV → `parseContactCsv` + `defaultContactMapping` round-trip test; plus `tsc -b && vite build`.
- **Security**: `node scripts/check-secrets.mjs` before commit.
