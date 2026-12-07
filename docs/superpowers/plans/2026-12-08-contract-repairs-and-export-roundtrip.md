# Contract Repairs, Security Hygiene & Backlog 16 Export Round-Trip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans (or swarm workers with strict disjoint file ownership) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Repair verified API/UI contract mismatches across Settings, Customer Portal, Loan Products, Customers, Loans, Dashboard, Reports, and Navigation, and complete Backlog 16's safe round-trip CSV exports in a single transaction snapshot.

**Architecture:** Preserve all existing NestJS security guards, Prisma migrations (`0001–0010`), zero-fee financial terms, and offline outbox identifiers. Extract pure contract/summary helpers in `pigmie-web` tested with Vitest in Node, and refactor `ReportsService.exportData` to share a single `RepeatableRead` `tx` with explicit safe field projections.

**Tech Stack:** NestJS 11, Prisma 7 (`@prisma/client`), class-validator, Jest, React 19, Vite, Zod, React Query, Decimal.js, Vitest.

## Global Constraints

- Do NOT modify `pigmie-api/prisma/schema.prisma` or any migration in `pigmie-api/prisma/migrations/`.
- Do NOT modify `contact-import.workflow.ts`, `contact-import.plan.ts`, `offline-queue.ts`, or `offline-workspace.ts`.
- Preserve `@Roles('org_admin')` restriction on `GET /reports/export` and `sanitizeCsvField` escaping on all exported CSV cells.
- Never select or export `idProofType`, `idProofNumberEncrypted`, `dateOfBirth`, `gender`, `photoUrl`, `guarantorName`, `guarantorPhone`, `authUserId`, or `portalAccessEnabled` in customer CSV exports.
- Never store credentials, tokens, or API keys in `localStorage` or browser storage.
- Never fabricate zero-rupee or no-payment receipts.
- Never claim `oxlint` ran if Windows Application Control blocks the native addon; state exact tool output and exit codes.

---

### Task 1: Backend Reports Snapshot & Backlog 16 Export Round-Trip (`pigmie-api`)

**Files:**
- Modify: `pigmie-api/src/modules/reports/reports.service.ts`
- Test: `pigmie-api/src/modules/reports/reports.service.spec.ts`

**Interfaces:**
- Produces `GET /reports/export?type=customers&format=csv` headers: `id,customerCode,fullName,phone,email,address,branchId,assignedAgentId,kycStatus,isActive`
- Produces `GET /reports/export?type=loans&format=csv` headers: `id,loanCode,customerId,loanProductId,principalAmount,interestType,interestRateAnnual,collectionFrequency,tenure,totalPayable,totalCollected,outstandingBalance,status,startDate,expectedEndDate,assignedAgentId`
- Keeps `collections` and `schedule` headers unchanged.

- [ ] **Step 1: Write failing tests in `reports.service.spec.ts`**

Add unit tests covering:
1. `customers` export selects exact 10 safe fields (never `idProofNumberEncrypted` or DOB/guarantor fields), orders deterministically, and formats `id,customerCode,fullName,phone,email,address,branchId,assignedAgentId,kycStatus,isActive` with `sanitizeCsvField`.
2. `loans` export selects and formats all 16 columns with decimal strings and `YYYY-MM-DD` dates (`''` for null dates).
3. `exportData` for `par`, `efficiency`, `agents` invokes `tenantPrisma.run` (with `RepeatableRead`) only once instead of nested `tenantPrisma.run` calls.

```ts
it('exports round-trip safe customer fields without identity secrets and escapes formulas', async () => {
  const { service, tx } = harness();
  tx.staff.findUnique.mockResolvedValue({
    id: agent.id,
    role: 'org_admin',
    branchId: null,
  });
  tx.customer.findMany.mockResolvedValue([
    {
      id: 'cust-1',
      customerCode: 'C-001',
      fullName: '=1+"2"',
      phone: '09876543210',
      email: 'a@example.test',
      address: '12 Main Rd',
      branchId: 'branch-1',
      assignedAgentId: 'agent-1',
      kycStatus: 'verified',
      isActive: true,
    },
  ]);
  const csv = await service.exportData('org', 'customers', {
    ...agent,
    role: 'org_admin',
  });
  expect(csv).toBe(
    'id,customerCode,fullName,phone,email,address,branchId,assignedAgentId,kycStatus,isActive\n' +
      '"cust-1","C-001","\'=1+""2""","09876543210","a@example.test","12 Main Rd","branch-1","agent-1","verified","true"',
  );
  expect(tx.customer.findMany).toHaveBeenCalledWith({
    where: { organizationId: 'org' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      customerCode: true,
      fullName: true,
      phone: true,
      email: true,
      address: true,
      branchId: true,
      assignedAgentId: true,
      kycStatus: true,
      isActive: true,
    },
  });
});

it('exports complete loan accounting columns and runs aggregate exports in a single transaction', async () => {
  const { service, tx, tenant } = harness();
  tx.staff.findUnique.mockResolvedValue({
    id: agent.id,
    role: 'org_admin',
    branchId: null,
  });
  tx.loan.findMany.mockResolvedValue([
    {
      id: 'loan-1',
      loanCode: 'LN-1',
      customerId: 'cust-1',
      loanProductId: 'prod-1',
      principalAmount: new Prisma.Decimal('10000.00'),
      interestType: 'flat',
      interestRateAnnual: new Prisma.Decimal('12.000'),
      collectionFrequency: 'daily',
      tenure: 100,
      totalPayable: new Prisma.Decimal('11200.00'),
      totalCollected: new Prisma.Decimal('224.00'),
      outstandingBalance: new Prisma.Decimal('10976.00'),
      status: 'active',
      startDate: new Date('2026-10-01T00:00:00.000Z'),
      expectedEndDate: null,
      assignedAgentId: 'agent-1',
    },
  ]);
  const loansCsv = await service.exportData('org', 'loans', {
    ...agent,
    role: 'org_admin',
  });
  expect(loansCsv).toBe(
    'id,loanCode,customerId,loanProductId,principalAmount,interestType,interestRateAnnual,collectionFrequency,tenure,totalPayable,totalCollected,outstandingBalance,status,startDate,expectedEndDate,assignedAgentId\n' +
      '"loan-1","LN-1","cust-1","prod-1","10000","flat","12","daily","100","11200","224","10976","active","2026-10-01","","agent-1"',
  );

  tenant.run.mockClear();
  tx.$queryRaw.mockResolvedValue([
    { par_1: new Prisma.Decimal(0.25), par_30: new Prisma.Decimal(0.1), par_90: null },
  ]);
  await service.exportData('org', 'par', { ...agent, role: 'org_admin' });
  expect(tenant.run).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 2: Run targeted Jest test to verify failure**

Run: `cd pigmie-api; npm.cmd test -- src/modules/reports/reports.service.spec.ts`
Expected: FAIL on old 2-column customer/3-column loan CSV format and nested `tenant.run` count.

- [ ] **Step 3: Implement single-tx helpers and expanded safe exports in `reports.service.ts`**

1. Extract private methods `computePortfolioAtRisk(tx, organizationId, staff)`, `computeCollectionEfficiency(tx, organizationId, query, user)`, and `computeAgentPerformance(tx, organizationId, user)` and have `getPortfolioAtRisk`, `getCollectionEfficiency`, `getAgentPerformance` wrap them in `tenantPrisma.run(...)`.
2. Change `exportData` to run inside `this.tenantPrisma.run(organizationId, async (tx) => ..., { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })` and call the `compute*` helpers with `tx` + `actor` directly.
3. Update `exportRecords` for `'customers'` and `'loans'` to use `this.csv(...)` with the 10 customer fields and 16 loan fields.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd pigmie-api; npm.cmd test -- src/modules/reports/reports.service.spec.ts`
Expected: PASS

---

### Task 2: Backend Loan Search & Customer KYC Filtering (`pigmie-api`)

**Files:**
- Modify: `pigmie-api/src/modules/loans/dto/query-loan.dto.ts`
- Modify: `pigmie-api/src/modules/loans/loans.service.ts`
- Create: `pigmie-api/src/modules/loans/loans-query.spec.ts`
- Modify: `pigmie-api/src/modules/customers/dto/query-customer.dto.ts`
- Modify: `pigmie-api/src/modules/customers/customers.service.ts`
- Modify: `pigmie-api/src/modules/customers/customer-assignment.spec.ts`

**Interfaces:**
- `QueryLoanDto.search?: string` (`@IsOptional() @IsString() @MaxLength(100)`)
- `QueryCustomerDto.kycStatus?: KycStatus` (`@IsOptional() @IsEnum(KycStatus)`)

- [ ] **Step 1: Write failing tests**

In `loans-query.spec.ts`: verify `LoansService.findAll` applies `AND: [{ OR: [{ loanCode: ... }, { customer: { fullName: ... } }, { customer: { phone: ... } }] }]` when `search` is provided while keeping `branch_manager` `customer: { branchId }` and `agent` `assignedAgentId` scoping intact.
In `customer-assignment.spec.ts`: verify `CustomersService.findAll` filters `kycStatus` when provided while retaining `agent`/`branch_manager` scope.

- [ ] **Step 2: Run targeted tests to verify failure**

Run: `cd pigmie-api; npm.cmd test -- src/modules/loans/loans-query.spec.ts src/modules/customers/customer-assignment.spec.ts`
Expected: FAIL (new query predicates absent).

- [ ] **Step 3: Implement DTO fields and service predicates**

Update `QueryLoanDto`, `LoansService.findAll`, `QueryCustomerDto`, and `CustomersService.findAll`, then ensure `npm.cmd run lint` passes.

- [ ] **Step 4: Run tests & API lint**

Run: `cd pigmie-api; npm.cmd test -- src/modules/loans/loans-query.spec.ts src/modules/customers/customer-assignment.spec.ts; npm.cmd run lint`
Expected: PASS

---

### Task 3: Web Settings Hygiene, Customer Portal Alignment & Loan Products Contracts (`pigmie-web`)

**Files:**
- Create: `pigmie-web/src/features/settings/lib/settings-contract.ts`
- Create: `pigmie-web/src/features/settings/lib/settings-contract.test.ts`
- Modify: `pigmie-web/src/features/settings/pages/settings-page.tsx`
- Modify: `pigmie-web/src/shared/lib/api-client.ts`
- Create: `pigmie-web/src/features/portal/lib/portal-contracts.ts`
- Create: `pigmie-web/src/features/portal/lib/portal-contracts.test.ts`
- Modify: `pigmie-web/src/features/portal/hooks/use-portal.ts`
- Modify: `pigmie-web/src/features/portal/pages/portal-dashboard-page.tsx`
- Modify: `pigmie-web/src/features/portal/pages/portal-loan-detail-page.tsx`
- Create: `pigmie-web/src/features/loan-products/lib/loan-product-contract.ts`
- Create: `pigmie-web/src/features/loan-products/lib/loan-product-contract.test.ts`
- Modify: `pigmie-web/src/features/loan-products/hooks/use-loan-products.ts`
- Modify: `pigmie-web/src/features/loan-products/pages/loan-products-page.tsx`

**Interfaces:**
- `buildPasswordResetRedirect(origin: string)` -> `${origin}/update-password`
- `buildPortalDashboardSummary(loans)` -> `{ totalActiveLoans, totalDisbursed, totalOutstanding }`
- `buildPortalLoanSummary(loan, schedule, collections)` -> `{ totalPayable, totalPaid, progressPercent, nextInstallment }`
- `formatProductTenureRange(minTenure, maxTenure, collectionFrequency)` & `buildLoanProductUpdatePayload({ name, isActive })`

- [ ] **Step 1: Write failing Vitest specs**

Write `settings-contract.test.ts` (redirect URL uses `/update-password`), `portal-contracts.test.ts` (parses actual `/portal/me`, `/portal/loans`, `/portal/loans/:id`, `/schedule`, `/collections` shapes using `principalAmount`, `outstandingBalance`, `interestRateAnnual`, `dueAmount`, `paidAmount`, excludes reversed collections from `totalPaid`, finds earliest unpaid non-waived installment), and `loan-product-contract.test.ts` (uses `isActive: boolean` instead of `status`, rejects invalid payload shape, formats tenure units for `daily`/`weekly`/`monthly`).

- [ ] **Step 2: Run Vitest on those 3 files to verify failure**

Run: `cd pigmie-web; npm.cmd test -- src/features/settings/lib/settings-contract.test.ts src/features/portal/lib/portal-contracts.test.ts src/features/loan-products/lib/loan-product-contract.test.ts`
Expected: FAIL (modules do not exist yet).

- [ ] **Step 3: Implement helpers, hooks, and page fixes**

1. `settings-page.tsx`: remove all `localStorage` `sms_*` and `notify_*` reads/writes, render read-only server-managed channel summary, fix password-reset redirect to `/update-password`, wire `"Sign out all sessions"` with `supabase.auth.signOut({ scope: 'global' })`.
2. `api-client.ts`: add `portal.downloadLoanStatement(id)`.
3. `use-portal.ts`, `portal-dashboard-page.tsx`, `portal-loan-detail-page.tsx`: use actual portal API endpoints + `portal-contracts.ts`, fix `/app/portal/dashboard` → `/portal/dashboard`, wire `downloadLoanStatement`, remove fake `"Pay Now via UPI"` button.
4. `use-loan-products.ts`, `loan-products-page.tsx`: use `isActive: boolean`, `₹` currency, frequency-aware tenure labels, clean details display, and `{ name, isActive }` update payload.

- [ ] **Step 4: Run Vitest + TypeScript build**

Run: `cd pigmie-web; npm.cmd test -- src/features/settings/lib/settings-contract.test.ts src/features/portal/lib/portal-contracts.test.ts src/features/loan-products/lib/loan-product-contract.test.ts; npm.cmd run build`
Expected: PASS

---

### Task 4: Web Staff Contract Fixes, List Pagination, Report Exports & Nav Alignment (`pigmie-web`)

**Files:**
- Create: `pigmie-web/src/features/customers/lib/list-query.ts`
- Create: `pigmie-web/src/features/customers/lib/list-query.test.ts`
- Modify: `pigmie-web/src/features/customers/pages/customers-list-page.tsx`
- Modify: `pigmie-web/src/features/customers/pages/customer-detail-page.tsx`
- Create: `pigmie-web/src/features/loans/lib/loan-detail-contract.ts`
- Create: `pigmie-web/src/features/loans/lib/loan-detail-contract.test.ts`
- Modify: `pigmie-web/src/features/loans/pages/loans-list-page.tsx`
- Modify: `pigmie-web/src/features/loans/pages/loan-detail-page.tsx`
- Modify: `pigmie-web/src/features/dashboard/pages/dashboard-page.tsx`
- Modify: `pigmie-web/src/features/reports/hooks/use-reports.ts`
- Modify: `pigmie-web/src/features/reports/pages/reports-page.tsx`
- Create: `pigmie-web/src/features/reports/utils/export-roundtrip.test.ts`
- Modify: `pigmie-web/src/shared/components/layout/sidebar.tsx`
- Modify: `pigmie-web/src/shared/components/layout/mobile-bottom-nav.tsx`

**Interfaces:**
- `buildCustomerListParams`, `buildLoanListParams`
- `getNextLoanInstallment(schedule)`, `getShareableLoanCollection(collections)`
- `ExportReportTarget = 'par' | 'efficiency' | 'agents' | 'customers' | 'loans' | 'collections' | 'schedule'`

- [ ] **Step 1: Write failing Vitest specs**

1. `list-query.test.ts`: builds server search/page/kyc/agent params cleanly, resetting to page 1 on filter changes.
2. `loan-detail-contract.test.ts`: picks earliest unpaid non-waived schedule row for Next Payment, excludes reversed collections from `Share Receipt` (returns `null` when only reversed or no collections exist, preventing `₹0` fabricated receipts).
3. `export-roundtrip.test.ts`: parses a sample 10-column exported `customers` CSV through `parseContactCsv` and `defaultContactMapping` from `contact-import.ts` and verifies all 6 contact fields auto-map with zero financial-header errors.

- [ ] **Step 2: Run Vitest on those 3 files to verify failure**

Run: `cd pigmie-web; npm.cmd test -- src/features/customers/lib/list-query.test.ts src/features/loans/lib/loan-detail-contract.test.ts src/features/reports/utils/export-roundtrip.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement staff UI, list pagination, report exports & nav alignment**

1. `customers-list-page.tsx` & `loans-list-page.tsx`: wire server-backed debounced `search`, `kycStatus` (customers), `agentId` (`my` filter), and Previous/Next `page` controls.
2. `customer-detail-page.tsx`: render boolean `customer.isActive` badge (`Active`/`Inactive`) and replace `alert()` with `toast`.
3. `loan-detail-page.tsx`: read `expectedEndDate`, derive Next Payment via `getNextLoanInstallment`, always allow `"Record Payment"` on `active`/`defaulted` loans, and disable `"Share Receipt"` when `getShareableLoanCollection(loan.collections)` is `null`.
4. `dashboard-page.tsx`: gate `/audit-logs?limit=5` query and Recent Activity section on `role === 'org_admin'`.
5. `use-reports.ts` & `reports-page.tsx`: support `ExportReportTarget` (`par`, `efficiency`, `agents`, `customers`, `loans`, `collections`, `schedule`) with explicit `org_admin` download actions for data exports.
6. `sidebar.tsx` & `mobile-bottom-nav.tsx`: align `Branches` and `Loan Products` visibility with `App.tsx` read roles (`org_admin`, `branch_manager`, `agent`, `accountant`).

- [ ] **Step 4: Run full Vitest + TypeScript build**

Run: `cd pigmie-web; npm.cmd test; npm.cmd run build`
Expected: PASS

---

### Task 5: End-to-End Integration, Verification & Code Review

- [ ] **Step 1: Merge swarm branches (if shared worktrees used) and inspect full `git diff`**
- [ ] **Step 2: Run `cd pigmie-api; npm.cmd run lint; npm.cmd run build; npm.cmd test; npm.cmd run verify:runtime-package` (and `test:e2e` outside sandbox if permitted)**
- [ ] **Step 3: Run `cd pigmie-web; npm.cmd test; npm.cmd run build` (and check `oxlint` if permitted)**
- [ ] **Step 4: Run `node scripts/check-secrets.mjs` (plus staged index scan before final commit)**
- [ ] **Step 5: Update docs (`RELEASE_CHECKPOINT.md` / `PIGMIE_FINANCE_IMPROVEMENT_PLAN.md` / `CHAT_HANDOFF.md`) with exact observed test counts and commit locally.**
