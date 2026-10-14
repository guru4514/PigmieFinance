import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { parse } from 'dotenv';
import { validateStaging } from './staging.mjs';
import { operatorFixtureClient } from './operator-fixture-client.mjs';

const config = parse(readFileSync(new URL('../.env.staging', import.meta.url)));
validateStaging(
  config,
  parse(readFileSync(new URL('../.env', import.meta.url))),
);
assert.equal(config.STAGING_PROJECT_REF, 'sjelnxrlkrvwjcgqbvre');
process.env.APP_ENV = 'staging';
process.env.RUNTIME_DATABASE_URL = config.RUNTIME_DATABASE_URL;
process.env.SUPABASE_URL = config.SUPABASE_URL;
const require = createRequire(import.meta.url);
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const {
  TenantPrismaService,
} = require('../dist/prisma/tenant-prisma.service.js');
const {
  ReportsService,
} = require('../dist/modules/reports/reports.service.js');
const {
  ApprovalsService,
} = require('../dist/modules/approvals/approvals.service.js');
const { businessDate } = require('../dist/modules/loans/utils/date.util.js');
const operator = operatorFixtureClient(config);
const runtime = new PrismaService();
const reports = new ReportsService(new TenantPrismaService(runtime));
const approvals = new ApprovalsService(
  new TenantPrismaService(runtime),
  {},
  {},
  {},
);
const orgId = randomUUID();
const ids = Object.fromEntries(
  [
    'branchA',
    'branchB',
    'admin',
    'manager',
    'accountant',
    'agentA',
    'agentB',
    'customerA',
    'customerB',
    'product',
    'active',
    'closed',
    'defaulted',
    'approval',
  ].map((key) => [key, randomUUID()]),
);
const today = businessDate();
const previous = new Date(today);
previous.setUTCDate(previous.getUTCDate() - 1);
const future = new Date(today);
future.setUTCDate(future.getUTCDate() + 1);
const journal = new URL(
  `../../.recovery/fixture-report-${orgId}.json`,
  import.meta.url,
);
let seeded = false;
let checkpoint = 'startup';
const user = (key, role, branchId = null) => ({
  type: 'staff',
  id: ids[key],
  organizationId: orgId,
  role,
  branchId,
});
const admin = user('admin', 'org_admin');
const manager = user('manager', 'branch_manager', ids.branchA);

try {
  await runtime.onModuleInit();
  mkdirSync(new URL('../../.recovery/', import.meta.url), { recursive: true });
  writeFileSync(
    journal,
    JSON.stringify({
      organizationId: orgId,
      kind: 'synthetic-report-scope',
      createdAt: new Date().toISOString(),
    }),
    { flag: 'wx' },
  );
  checkpoint = 'synthetic_seed';
  await operator.$transaction(
    async (tx) => {
      await tx.organization.create({
        data: { id: orgId, name: 'Synthetic report scope verification' },
      });
      await tx.branch.createMany({
        data: [
          { id: ids.branchA, organizationId: orgId, name: 'Synthetic A' },
          { id: ids.branchB, organizationId: orgId, name: 'Synthetic B' },
        ],
      });
      await tx.staff.createMany({
        data: [
          ['admin', 'org_admin', ids.branchA],
          ['manager', 'branch_manager', ids.branchA],
          ['accountant', 'accountant', ids.branchA],
          ['agentA', 'agent', ids.branchA],
          ['agentB', 'agent', ids.branchB],
        ].map(([key, role, branchId]) => ({
          id: ids[key],
          organizationId: orgId,
          branchId,
          role,
          authUserId: randomUUID(),
          fullName: `Synthetic ${key}`,
          email: `${key}-${orgId}@example.invalid`,
        })),
      });
      await tx.customer.createMany({
        data: [
          {
            id: ids.customerA,
            organizationId: orgId,
            branchId: ids.branchA,
            assignedAgentId: ids.agentB,
            fullName: 'Synthetic A',
            phone: '9000000001',
          },
          {
            id: ids.customerB,
            organizationId: orgId,
            branchId: ids.branchB,
            assignedAgentId: ids.agentB,
            fullName: 'Synthetic B',
            phone: '9000000002',
          },
        ],
      });
      await tx.loanProduct.create({
        data: {
          id: ids.product,
          organizationId: orgId,
          name: 'Synthetic zero-fee',
          interestType: 'flat',
          interestRateAnnual: 0,
          collectionFrequency: 'daily',
          minAmount: 1,
          maxAmount: 1000,
          minTenure: 1,
          maxTenure: 10,
        },
      });
      for (const [
        key,
        status,
        customerId,
        assignedAgentId,
        totalPayable,
        totalCollected,
      ] of [
        ['active', 'active', ids.customerA, ids.agentA, 200, 25],
        ['closed', 'closed', ids.customerA, ids.agentA, 100, 100],
        ['defaulted', 'defaulted', ids.customerB, ids.agentB, 50, 0],
      ]) {
        await tx.loan.create({
          data: {
            id: ids[key],
            organizationId: orgId,
            customerId,
            assignedAgentId,
            loanProductId: ids.product,
            loanCode: `SYNTHETIC-${key}`,
            status,
            principalAmount: totalPayable,
            interestType: 'flat',
            interestRateAnnual: 0,
            collectionFrequency: 'daily',
            tenure: key === 'active' ? 2 : 1,
            installmentAmount: key === 'active' ? 100 : totalPayable,
            totalPayable,
            totalCollected,
            outstandingBalance: totalPayable - totalCollected,
            startDate: previous,
          },
        });
      }
      await tx.loanSchedule.createMany({
        data: [
          {
            loanId: ids.active,
            installmentNumber: 1,
            dueDate: previous,
            principalComponent: 100,
            interestComponent: 0,
            dueAmount: 100,
            paidAmount: 25,
            status: 'partially_paid',
          },
          {
            loanId: ids.active,
            installmentNumber: 2,
            dueDate: previous,
            principalComponent: 100,
            interestComponent: 0,
            dueAmount: 100,
            paidAmount: 0,
            status: 'pending',
          },
          {
            loanId: ids.closed,
            installmentNumber: 1,
            dueDate: previous,
            principalComponent: 100,
            interestComponent: 0,
            dueAmount: 100,
            paidAmount: 100,
            status: 'paid',
          },
          {
            loanId: ids.defaulted,
            installmentNumber: 1,
            dueDate: previous,
            principalComponent: 50,
            interestComponent: 0,
            dueAmount: 50,
            paidAmount: 0,
            status: 'pending',
          },
        ],
      });
      await tx.collection.createMany({
        data: [today, future].map((collectionDate, index) => ({
          id: randomUUID(),
          clientGeneratedId: randomUUID(),
          organizationId: orgId,
          customerId: ids.customerA,
          loanId: ids.active,
          collectedById: ids.agentA,
          amount: index === 0 ? 25 : 7,
          collectionDate,
          collectedAt: collectionDate,
          receiptNumber: `SYNTHETIC-${orgId}-${index}`,
          status: 'recorded',
        })),
      });
      await tx.approvalRequest.create({
        data: {
          id: ids.approval,
          organizationId: orgId,
          actionType: 'write_off_loan',
          entityType: 'loan',
          entityId: ids.active,
          submittedById: ids.admin,
          payload: {},
          reason: 'Synthetic independent review check',
        },
      });
    },
    { timeout: 30000, maxWait: 10000 },
  );
  seeded = true;
  checkpoint = 'report_populations';
  const comparison = await reports.getBranchComparison(orgId, admin);
  const branchA = comparison.data.find((row) => row.branch_id === ids.branchA);
  const branchB = comparison.data.find((row) => row.branch_id === ids.branchB);
  assert.equal(branchA.active_loans_count, 1);
  assert.equal(branchA.overdue_count, 1);
  assert.equal(branchA.number_of_agents, 1);
  assert.equal(branchA.collections_this_month, 25);
  assert.equal(branchB.active_loans_count, 0);
  assert.equal(branchB.total_outstanding_amount, 50);
  assert.equal(branchB.overdue_count, 1);
  const efficiency = await reports.getCollectionEfficiency(
    orgId,
    {
      dateFrom: previous.toISOString().slice(0, 10),
      dateTo: today.toISOString().slice(0, 10),
    },
    manager,
  );
  assert.equal(efficiency.data.length, 1);
  assert.equal(efficiency.data[0].staff_id, ids.agentA);
  assert.equal(efficiency.data[0].total_due, 300);
  assert.equal(efficiency.data[0].total_collected, 125);
  assert.equal(efficiency.data[0].efficiency_percent, 41.67);
  const performance = await reports.getAgentPerformance(orgId, manager);
  assert.deepEqual(
    new Set(performance.data.map((row) => row.staff_id)),
    new Set([ids.agentA, ids.agentB]),
  );
  assert.equal(
    performance.data.find((row) => row.staff_id === ids.agentA).total_collected,
    25,
  );
  assert.equal(
    performance.data.find((row) => row.staff_id === ids.agentB)
      .customers_assigned,
    1,
  );
  checkpoint = 'current_role_and_branch';
  await operator.staff.update({
    where: { id: ids.admin, organizationId: orgId },
    data: { role: 'agent' },
  });
  for (const invoke of [
    () => reports.getCollectionEfficiency(orgId, {}, admin),
    () => reports.getAgentPerformance(orgId, admin),
    () => reports.getBranchComparison(orgId, admin),
    () => reports.exportData(orgId, 'customers', admin),
  ])
    await assert.rejects(invoke, (error) => error?.getStatus?.() === 403);
  await operator.staff.update({
    where: { id: ids.admin, organizationId: orgId },
    data: { role: 'org_admin' },
  });
  await operator.staff.update({
    where: { id: ids.manager, organizationId: orgId },
    data: { branchId: ids.branchB },
  });
  const changedBranch = await reports.getCollectionEfficiency(
    orgId,
    {},
    manager,
  );
  assert.equal(changedBranch.data.length, 1);
  assert.equal(changedBranch.data[0].staff_id, ids.agentB);
  assert.equal(changedBranch.data[0].total_due, 50);
  await operator.staff.update({
    where: { id: ids.manager, organizationId: orgId },
    data: { isActive: false },
  });
  await assert.rejects(
    () => reports.getDashboardSummary(orgId, manager),
    (error) => error?.getStatus?.() === 403,
  );
  checkpoint = 'independent_approval';
  for (const invoke of [
    () => approvals.approve(orgId, ids.approval, ids.admin),
    () => approvals.reject(orgId, ids.approval, ids.admin, {}),
  ])
    await assert.rejects(invoke, (error) => error?.getStatus?.() === 403);
  assert.equal(
    (
      await operator.approvalRequest.findUniqueOrThrow({
        where: { id: ids.approval },
      })
    ).status,
    'pending',
  );
  await operator.staff.update({
    where: { id: ids.manager, organizationId: orgId },
    data: { branchId: ids.branchA, isActive: true },
  });
  await approvals.reject(orgId, ids.approval, ids.manager, {
    reviewNote: 'Synthetic independent reviewer',
  });
  assert.equal(
    (
      await operator.approvalRequest.findUniqueOrThrow({
        where: { id: ids.approval },
      })
    ).status,
    'rejected',
  );
  console.log(
    'Restricted runtime report SQL, current role/branch/deactivation and independent approval review checks passed.',
  );
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)
      ? error.code
      : 'CHECK_FAILED';
  console.error(
    `Staging report scope failed at ${checkpoint} (${code}); no credentials printed.`,
  );
  process.exitCode = 1;
} finally {
  try {
    if (seeded)
      await operator.$transaction(
        async (tx) => {
          await tx.approvalRequest.deleteMany({
            where: { organizationId: orgId },
          });
          await tx.auditLog.deleteMany({ where: { organizationId: orgId } });
          await tx.collection.deleteMany({ where: { organizationId: orgId } });
          await tx.loanSchedule.deleteMany({
            where: { loan: { organizationId: orgId } },
          });
          await tx.loan.deleteMany({ where: { organizationId: orgId } });
          await tx.loanProduct.deleteMany({ where: { organizationId: orgId } });
          await tx.customer.deleteMany({ where: { organizationId: orgId } });
          await tx.staff.deleteMany({ where: { organizationId: orgId } });
          await tx.branch.deleteMany({ where: { organizationId: orgId } });
          await tx.organization.deleteMany({ where: { id: orgId } });
        },
        { timeout: 30000, maxWait: 10000 },
      );
    assert.equal(
      await operator.organization.count({ where: { id: orgId } }),
      0,
    );
    try {
      unlinkSync(journal);
    } catch {
      /* A failed startup does not create a journal. */
    }
    console.log('Synthetic report fixtures removed; cleanup verified.');
  } catch {
    console.error('Synthetic report fixture cleanup needs attention.');
    process.exitCode = 1;
  }
  await operator.$disconnect();
  await runtime.onModuleDestroy();
}
