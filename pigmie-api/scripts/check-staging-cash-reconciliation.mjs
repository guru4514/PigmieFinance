import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from 'dotenv';
import { validateStaging } from './staging.mjs';
import { operatorFixtureClient } from './operator-fixture-client.mjs';

const config = parse(readFileSync(new URL('../.env.staging', import.meta.url)));
validateStaging(
  config,
  parse(readFileSync(new URL('../.env', import.meta.url))),
);
assert.equal(config.STAGING_PROJECT_REF, 'sjelnxrlkrvwjcgqbvre');
for (const key of ['RUNTIME_DATABASE_URL', 'SUPABASE_URL'])
  process.env[key] = config[key];
process.env.APP_ENV = 'staging';
const require = createRequire(import.meta.url);
const { PrismaService } = require('../dist/prisma/prisma.service.js');
const {
  TenantPrismaService,
} = require('../dist/prisma/tenant-prisma.service.js');
const {
  CashDepositsService,
} = require('../dist/modules/cash-deposits/cash-deposits.service.js');
const {
  CollectionsService,
} = require('../dist/modules/collections/collections.service.js');
const { businessDate } = require('../dist/modules/loans/utils/date.util.js');
const operator = operatorFixtureClient(config);
const runtimeA = new PrismaService();
const runtimeB = new PrismaService();
const tenantA = new TenantPrismaService(runtimeA);
const tenantB = new TenantPrismaService(runtimeB);
const cashA = new CashDepositsService(tenantA, runtimeA);
const cashB = new CashDepositsService(tenantB, runtimeB);
const payments = new CollectionsService(tenantA, runtimeA, {
  sendPaymentConfirmation: async () => {},
});
const orgId = randomUUID();
const foreignOrgId = randomUUID();
const ids = Object.fromEntries(
  [
    'branchA',
    'branchB',
    'admin',
    'manager',
    'accountant',
    'agentA',
    'agentB',
    'inactive',
    'foreignAgent',
  ].map((key) => [key, randomUUID()]),
);
const today = businessDate();
const day = 86400000;
const date = (offset) => new Date(today.getTime() + offset * day);
const dateString = (offset = 0) => date(offset).toISOString().slice(0, 10);
const journal = new URL(
  `../../.recovery/fixture-cash-${orgId}.json`,
  import.meta.url,
);
const user = (key, role, branchId = null) => ({
  type: 'staff',
  id: ids[key],
  organizationId: orgId,
  role,
  branchId,
});
const admin = user('admin', 'org_admin');
const manager = user('manager', 'branch_manager', ids.branchA);
let seeded = false;
let checkpoint = 'restricted startup';
const terms = {
  version: 1,
  currency: 'INR',
  businessTimezone: 'Asia/Kolkata',
  paymentAllocation: 'oldest_installment_proportional_components_v1',
  earlyClosure: 'unpaid_principal_daily_accrued_interest_v1',
  rounding: 'INR_two_decimal_half_up',
  lateFee: '0.00',
  processingFee: '0.00',
  preClosurePenalty: '0.00',
};

try {
  const starts = await Promise.allSettled([
    runtimeA.onModuleInit(),
    runtimeB.onModuleInit(),
  ]);
  assert.ok(starts.every((result) => result.status === 'fulfilled'));
  mkdirSync(new URL('../../.recovery/', import.meta.url), { recursive: true });
  writeFileSync(
    journal,
    JSON.stringify({
      organizationIds: [orgId, foreignOrgId],
      project: config.STAGING_PROJECT_REF,
      syntheticOnly: true,
    }),
    { flag: 'wx', mode: 0o600 },
  );
  checkpoint = 'synthetic fixture seed';
  const loans = await operator.$transaction(
    async (tx) => {
      await tx.organization.createMany({
        data: [
          { id: orgId, name: 'Synthetic cash reconciliation' },
          { id: foreignOrgId, name: 'Synthetic foreign cash' },
        ],
      });
      await tx.branch.createMany({
        data: [
          { id: ids.branchA, organizationId: orgId, name: 'Synthetic A' },
          { id: ids.branchB, organizationId: orgId, name: 'Synthetic B' },
        ],
      });
      for (const [key, role, branchId, organizationId] of [
        ['admin', 'org_admin', ids.branchA, orgId],
        ['manager', 'branch_manager', ids.branchA, orgId],
        ['accountant', 'accountant', ids.branchA, orgId],
        ['agentA', 'agent', ids.branchA, orgId],
        ['inactive', 'agent', ids.branchA, orgId],
        ['agentB', 'agent', ids.branchB, orgId],
        ['foreignAgent', 'agent', null, foreignOrgId],
      ])
        await tx.staff.create({
          data: {
            id: ids[key],
            organizationId,
            branchId,
            role,
            authUserId: randomUUID(),
            fullName: `Synthetic ${key}`,
            email: `${key}-${orgId}@example.invalid`,
          },
        });
      const product = await tx.loanProduct.create({
        data: {
          organizationId: orgId,
          name: 'Synthetic cash zero-fee',
          interestType: 'flat',
          interestRateAnnual: 0,
          collectionFrequency: 'daily',
          minAmount: 1,
          maxAmount: 5000,
          minTenure: 1,
          maxTenure: 10,
        },
      });
      const result = {};
      for (const [key, branchId] of [
        ['agentA', ids.branchA],
        ['inactive', ids.branchA],
        ['agentB', ids.branchB],
        ['admin', ids.branchA],
      ]) {
        const customer = await tx.customer.create({
          data: {
            organizationId: orgId,
            fullName: `Synthetic ${key}`,
            phone: `synthetic-${key}`,
            assignedAgentId: ids[key],
            branchId,
          },
        });
        const loan = await tx.loan.create({
          data: {
            organizationId: orgId,
            customerId: customer.id,
            loanProductId: product.id,
            assignedAgentId: ids[key],
            loanCode: `SYNTHETIC-CASH-${key}`,
            principalAmount: 2000,
            financialTerms: terms,
            interestType: 'flat',
            interestRateAnnual: 0,
            collectionFrequency: 'daily',
            tenure: 1,
            installmentAmount: 2000,
            totalPayable: 2000,
            totalCollected: 0,
            outstandingBalance: 2000,
            status: 'active',
            startDate: date(-2),
          },
        });
        await tx.loanSchedule.create({
          data: {
            loanId: loan.id,
            installmentNumber: 1,
            dueDate: date(-1),
            principalComponent: 2000,
            interestComponent: 0,
            dueAmount: 2000,
            paidAmount: 0,
            paidPrincipal: 0,
            paidInterest: 0,
            paidFees: 0,
            status: 'pending',
          },
        });
        result[key] = loan;
      }
      await tx.cashDeposit.create({
        data: {
          organizationId: foreignOrgId,
          agentId: ids.foreignAgent,
          amount: 999,
          depositDate: today,
          status: 'verified',
        },
      });
      return result;
    },
    { timeout: 30000, maxWait: 10000 },
  );
  seeded = true;
  const payment = (key, amount, offset = 0, collectionMethod = 'cash') =>
    payments.recordCollection(orgId, ids[key], {
      clientGeneratedId: randomUUID(),
      loanId: loans[key].id,
      amount,
      collectionDate: dateString(offset),
      collectedAt: new Date().toISOString(),
      collectionMethod,
    });
  const priorReceipt = await payment('agentA', 100, -1);
  await payment('agentA', 40);
  await payment('agentA', 900, -1, 'other');
  await payment('inactive', 70, -1);
  await payment('agentB', 80);
  await payment('admin', 75);
  const handover = async (key, amount, offset, status) => {
    const deposit = await cashA.create(orgId, ids[key], {
      amount,
      depositDate: dateString(offset),
    });
    if (status !== 'pending')
      await cashA.verify(
        orgId,
        deposit.id,
        key === 'admin' ? ids.manager : ids.admin,
        { status, notes: 'Synthetic handover review' },
      );
    return deposit;
  };
  await handover('agentA', 50, -1, 'verified');
  await handover('agentA', 25, 0, 'verified');
  await handover('agentA', 15, -1, 'pending');
  await handover('agentA', 8, 0, 'discrepancy');
  await handover('agentA', 999, 1, 'verified');
  const inactiveDeposit = await handover('inactive', 20, -1, 'pending');
  await operator.staff.update({
    where: { id: ids.inactive, organizationId: orgId },
    data: { isActive: false },
  });
  await cashA.verify(orgId, inactiveDeposit.id, ids.admin, {
    status: 'verified',
  });
  const report = (caller = admin) =>
    cashA.getReconciliation(orgId, dateString(), dateString(), caller);
  const row = (rows, key) => rows.find((item) => item.agentId === ids[key]);
  checkpoint = 'carry-forward partial handover and inactive balances';
  let rows = await report();
  assert.equal(row(rows, 'agentA').openingBalance, 50);
  assert.equal(row(rows, 'agentA').totalCollected, 40);
  assert.equal(row(rows, 'agentA').totalDeposited, 25);
  assert.equal(row(rows, 'agentA').closingBalance, 65);
  assert.equal(row(rows, 'agentA').pendingHandoverBalance, 15);
  assert.equal(row(rows, 'agentA').disputedHandoverBalance, 8);
  assert.equal(row(rows, 'inactive').closingBalance, 50);
  assert.equal(row(rows, 'inactive').isActive, false);
  assert.equal(row(rows, 'admin').totalCollected, 75);
  assert.ok(!rows.some((item) => item.agentId === ids.foreignAgent));
  assert.equal(
    (await report(user('accountant', 'accountant'))).length,
    rows.length,
  );
  const managerRows = await report(manager);
  assert.ok(managerRows.some((item) => item.agentId === ids.inactive));
  assert.ok(!managerRows.some((item) => item.agentId === ids.agentB));
  await assert.rejects(
    () => report(user('agentA', 'org_admin')),
    (error) => error?.getStatus?.() === 403,
  );
  await assert.rejects(
    () =>
      cashA.getReconciliation(foreignOrgId, dateString(), dateString(), admin),
    (error) => error?.getStatus?.() === 403,
  );
  const own = await cashA.findAll(
    orgId,
    { agentId: ids.foreignAgent },
    user('agentA', 'agent', ids.branchA),
  );
  assert.ok(own.every((item) => item.agentId === ids.agentA));

  checkpoint = 'independent and concurrent verification';
  const self = await handover('admin', 1, 0, 'pending');
  await assert.rejects(
    () => cashA.verify(orgId, self.id, ids.admin, { status: 'verified' }),
    (error) => error?.getStatus?.() === 403,
  );
  const raced = await handover('agentA', 9, 0, 'pending');
  const race = await Promise.allSettled([
    cashA.verify(orgId, raced.id, ids.admin, { status: 'verified' }),
    cashB.verify(orgId, raced.id, ids.manager, { status: 'verified' }),
  ]);
  assert.equal(
    race.filter((result) => result.status === 'fulfilled').length,
    1,
  );
  const denied = race.find((result) => result.status === 'rejected');
  assert.equal(denied.reason?.getStatus?.(), 404);
  assert.equal(
    await operator.auditLog.count({
      where: {
        organizationId: orgId,
        entityId: raced.id,
        action: 'cash_handover.reviewed',
      },
    }),
    1,
  );

  checkpoint = 'audit failure rollback';
  const uncommitted = await handover('agentA', 12, 0, 'pending');
  const failingCash = new CashDepositsService(
    {
      run: (organizationId, action) =>
        tenantA.run(organizationId, (tx) =>
          action(
            new Proxy(tx, {
              get(target, property) {
                if (property === 'auditLog')
                  return {
                    create: async () => {
                      throw new Error('Synthetic audit failure');
                    },
                  };
                const value = target[property];
                return typeof value === 'function' ? value.bind(target) : value;
              },
            }),
          ),
        ),
    },
    runtimeA,
  );
  await assert.rejects(
    () =>
      failingCash.verify(orgId, uncommitted.id, ids.admin, {
        status: 'verified',
      }),
    /Synthetic audit failure/,
  );
  assert.equal(
    (
      await operator.cashDeposit.findUniqueOrThrow({
        where: { id: uncommitted.id },
      })
    ).status,
    'pending',
  );
  assert.equal(
    await operator.auditLog.count({
      where: {
        organizationId: orgId,
        entityId: uncommitted.id,
        action: 'cash_handover.reviewed',
      },
    }),
    0,
  );

  checkpoint = 'later reversal preserves negative corrected balance';
  await payments.reverseCollection(
    orgId,
    priorReceipt.collection.id,
    ids.admin,
    'Synthetic cash reconciliation reversal',
  );
  rows = await report();
  assert.equal(row(rows, 'agentA').openingBalance, -50);
  assert.equal(row(rows, 'agentA').closingBalance, -44);
  assert.equal(row(rows, 'agentA').totalReversed, 0);
  assert.equal(row(rows, 'agentA').reversalsRecordedInPeriod, 100);
  assert.equal(row(rows, 'agentA').pendingHandoverBalance, 27);
  assert.equal(row(rows, 'agentA').disputedHandoverBalance, 8);
  assert.equal(
    row(
      await cashA.getReconciliation(
        orgId,
        dateString(-1),
        dateString(-1),
        admin,
      ),
      'agentA',
    ).closingBalance,
    -50,
  );

  checkpoint = 'India reversal timestamp boundaries';
  const midnight = today.getTime() - 330 * 60 * 1000;
  await operator.collection.createMany({
    data: [
      [5, midnight - 1],
      [7, midnight],
      [11, midnight + day],
    ].map(([amount, reversedAt]) => ({
      organizationId: orgId,
      customerId: loans.agentB.customerId,
      loanId: loans.agentB.id,
      collectedById: ids.agentB,
      clientGeneratedId: randomUUID(),
      amount,
      collectionDate: today,
      collectedAt: today,
      status: 'reversed',
      reversedAt: new Date(reversedAt),
      reversedById: ids.admin,
      reversedReason: 'Synthetic boundary fixture',
    })),
  });
  rows = await report();
  assert.equal(row(rows, 'agentB').totalReversed, 23);
  assert.equal(row(rows, 'agentB').reversalsRecordedInPeriod, 7);
  assert.equal(row(rows, 'agentB').closingBalance, 80);

  checkpoint = 'consistent report snapshot during verification';
  let signalSnapshot;
  let releaseSnapshot;
  const snapshotReady = new Promise((done) => {
    signalSnapshot = done;
  });
  const snapshotRelease = new Promise((done) => {
    releaseSnapshot = done;
  });
  const snapshotCash = new CashDepositsService(
    {
      run: (organizationId, action, options) =>
        tenantA.run(
          organizationId,
          (tx) =>
            action(
              new Proxy(tx, {
                get(target, property) {
                  if (property === 'staff')
                    return new Proxy(target.staff, {
                      get(staff, key) {
                        if (key === 'findMany')
                          return async (...args) => {
                            signalSnapshot();
                            await snapshotRelease;
                            return staff.findMany(...args);
                          };
                        const value = staff[key];
                        return typeof value === 'function'
                          ? value.bind(staff)
                          : value;
                      },
                    });
                  const value = target[property];
                  return typeof value === 'function'
                    ? value.bind(target)
                    : value;
                },
              }),
            ),
          options,
        ),
    },
    runtimeA,
  );
  const snapshot = snapshotCash.getReconciliation(
    orgId,
    dateString(),
    dateString(),
    admin,
  );
  // Retain a rejection handler while the deliberately paused transaction waits.
  void snapshot.catch(() => {});
  try {
    await Promise.race([
      snapshotReady,
      snapshot.then(() => {
        throw new Error('Snapshot did not pause');
      }),
    ]);
    await cashB.verify(orgId, uncommitted.id, ids.manager, {
      status: 'verified',
    });
  } finally {
    releaseSnapshot();
  }
  const snapshotRows = await snapshot;
  assert.equal(row(snapshotRows, 'agentA').closingBalance, -44);
  assert.equal(row(snapshotRows, 'agentA').pendingHandoverBalance, 27);
  const afterSnapshot = await report();
  assert.equal(row(afterSnapshot, 'agentA').closingBalance, -56);
  assert.equal(row(afterSnapshot, 'agentA').pendingHandoverBalance, 15);

  checkpoint = 'current branch and deactivated caller';
  await operator.staff.update({
    where: { id: ids.manager, organizationId: orgId },
    data: { branchId: ids.branchB },
  });
  const changed = await report(manager);
  assert.ok(changed.some((item) => item.agentId === ids.agentB));
  assert.ok(!changed.some((item) => item.agentId === ids.agentA));
  const outOfBranch = await handover('agentA', 2, 0, 'pending');
  await assert.rejects(
    () =>
      cashA.verify(orgId, outOfBranch.id, ids.manager, { status: 'verified' }),
    (error) => error?.getStatus?.() === 404,
  );
  await operator.staff.update({
    where: { id: ids.accountant, organizationId: orgId },
    data: { isActive: false },
  });
  await assert.rejects(
    () => report(user('accountant', 'accountant')),
    (error) => error?.getStatus?.() === 403,
  );
  await operator.staff.update({
    where: { id: ids.admin, organizationId: orgId },
    data: { role: 'agent' },
  });
  await assert.rejects(
    () => report(admin),
    (error) => error?.getStatus?.() === 403,
  );
  console.log(
    'Restricted cash reconciliation passed: carry-forward, partial/independent/concurrent handover, inactive/non-agent staff, audit rollback, later reversal, India boundaries and tenant/current-role scope.',
  );
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)
      ? error.code
      : 'CHECK_FAILED';
  console.error(
    `Staging cash reconciliation failed at ${checkpoint} (${code}); raw diagnostics suppressed.`,
  );
  process.exitCode = 1;
} finally {
  try {
    if (seeded)
      await operator.$transaction(
        async (tx) => {
          for (const organizationId of [orgId, foreignOrgId]) {
            await tx.auditLog.deleteMany({ where: { organizationId } });
            await tx.cashDeposit.deleteMany({ where: { organizationId } });
            await tx.collection.deleteMany({ where: { organizationId } });
            await tx.loanSchedule.deleteMany({
              where: { loan: { organizationId } },
            });
            await tx.loan.deleteMany({ where: { organizationId } });
            await tx.loanProduct.deleteMany({ where: { organizationId } });
            await tx.customer.deleteMany({ where: { organizationId } });
            await tx.staff.deleteMany({ where: { organizationId } });
            await tx.branch.deleteMany({ where: { organizationId } });
            await tx.organization.deleteMany({ where: { id: organizationId } });
          }
        },
        { timeout: 30000, maxWait: 10000 },
      );
    assert.equal(
      await operator.organization.count({
        where: { id: { in: [orgId, foreignOrgId] } },
      }),
      0,
    );
    try {
      unlinkSync(journal);
    } catch {
      /* Startup may not have created a journal. */
    }
    console.log('Synthetic cash fixtures removed; cleanup verified.');
  } catch {
    console.error(
      'Synthetic cash fixture cleanup needs attention; journal retained.',
    );
    process.exitCode = 1;
  }
  const shutdown = await Promise.allSettled([
    operator.$disconnect(),
    runtimeA.onModuleDestroy(),
    runtimeB.onModuleDestroy(),
  ]);
  if (shutdown.some((result) => result.status === 'rejected')) {
    console.error(
      'Synthetic cash verification client shutdown needs attention.',
    );
    process.exitCode = 1;
  }
}
