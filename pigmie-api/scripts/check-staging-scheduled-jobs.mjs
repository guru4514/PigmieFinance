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
  ScheduledTasksService,
} = require('../dist/modules/jobs/scheduled-tasks.service.js');
const {
  CollectionsService,
} = require('../dist/modules/collections/collections.service.js');
const { businessDate } = require('../dist/modules/loans/utils/date.util.js');
const operator = operatorFixtureClient(config);
const runtimeA = new PrismaService();
const runtimeB = new PrismaService();
const tenantA = new TenantPrismaService(runtimeA);
const tenantB = new TenantPrismaService(runtimeB);
const orgId = randomUUID();
const journal = new URL(
  `../../.recovery/fixture-scheduled-${orgId}.json`,
  import.meta.url,
);
// Production job discovery is global. This verification intentionally enumerates
// only its freshly created synthetic organization through the same restricted login.
function job(runtime, tenant) {
  const checkedTenant = {
    run: async (...args) => {
      try {
        return await tenant.run(...args);
      } catch (error) {
        const code =
          typeof error?.code === 'string' &&
          /^[A-Z0-9_]{1,64}$/.test(error.code)
            ? error.code
            : 'CHECK_FAILED';
        const sqlState =
          typeof error?.meta?.code === 'string' &&
          /^[A-Z0-9]{5}$/.test(error.meta.code)
            ? error.meta.code
            : 'UNAVAILABLE';
        console.error(
          `Synthetic scheduled transaction failed (${code}; SQLSTATE ${sqlState}).`,
        );
        throw error;
      }
    },
  };
  return new ScheduledTasksService(
    new Proxy(runtime, {
      get(target, property) {
        if (property === '$queryRaw')
          return async (...args) =>
            (await target.$queryRaw(...args)).filter((row) => row.id === orgId);
        const value = target[property];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }),
    checkedTenant,
    // Fixture-only processing is not evidence of a successful organization-wide cron.
    { run: (_name, work) => work() },
  );
}
const jobA = job(runtimeA, tenantA);
const jobB = job(runtimeB, tenantB);
const payments = new CollectionsService(tenantB, runtimeB, {
  sendPaymentConfirmation: async () => {},
});
const today = businessDate();
const day = 86400000;
const date = (offset) => new Date(today.getTime() + offset * day);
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
let seeded = false;
let checkpoint = 'restricted startup';
async function parallelChecks(checks) {
  const results = await Promise.allSettled(checks);
  assert.ok(results.every((result) => result.status === 'fulfilled'));
}
try {
  await parallelChecks([runtimeA.onModuleInit(), runtimeB.onModuleInit()]);
  mkdirSync(new URL('../../.recovery/', import.meta.url), {
    recursive: true,
    mode: 0o700,
  });
  writeFileSync(
    journal,
    JSON.stringify({
      organizationId: orgId,
      project: config.STAGING_PROJECT_REF,
      syntheticOnly: true,
    }),
    { flag: 'wx', mode: 0o600 },
  );
  checkpoint = 'synthetic seed';
  const fixture = await operator.$transaction(
    async (tx) => {
      await tx.organization.create({
        data: { id: orgId, name: 'Synthetic scheduled verification' },
      });
      const staff = await tx.staff.create({
        data: {
          organizationId: orgId,
          authUserId: randomUUID(),
          fullName: 'Synthetic admin',
          email: 'scheduled@example.test',
          role: 'org_admin',
        },
      });
      const customer = await tx.customer.create({
        data: {
          organizationId: orgId,
          fullName: 'Synthetic customer',
          phone: 'synthetic-only',
          assignedAgentId: staff.id,
        },
      });
      const product = await tx.loanProduct.create({
        data: {
          organizationId: orgId,
          name: 'Synthetic zero-fee',
          interestType: 'flat',
          interestRateAnnual: 12,
          collectionFrequency: 'daily',
          minAmount: 1,
          maxAmount: 1000,
          minTenure: 1,
          maxTenure: 100,
        },
      });
      async function loan(code, offsets, stalePaid = false) {
        const total = 110 * offsets.length;
        const item = await tx.loan.create({
          data: {
            organizationId: orgId,
            customerId: customer.id,
            loanProductId: product.id,
            loanCode: code,
            principalAmount: 100 * offsets.length,
            financialTerms: terms,
            interestType: 'flat',
            interestRateAnnual: 12,
            collectionFrequency: 'daily',
            tenure: offsets.length,
            installmentAmount: 110,
            totalPayable: total,
            totalCollected: stalePaid ? total : 0,
            outstandingBalance: stalePaid ? 0 : total,
            status: 'active',
            assignedAgentId: staff.id,
            startDate: date(-100),
          },
        });
        await tx.loanSchedule.createMany({
          data: offsets.map((offset, index) => ({
            loanId: item.id,
            installmentNumber: index + 1,
            dueDate: date(offset),
            principalComponent: 100,
            interestComponent: 10,
            dueAmount: 110,
            paidAmount: stalePaid ? 110 : 0,
            paidPrincipal: stalePaid ? 100 : 0,
            paidInterest: stalePaid ? 10 : 0,
            paidFees: 0,
            status: stalePaid ? 'overdue' : 'pending',
          })),
        });
        return item;
      }
      return {
        staff,
        race: await loan('JOB-RACE', [-1]),
        recovery: await loan('JOB-RECOVERY', [-91, 1]),
        stale: await loan('JOB-STALE', [-91], true),
        boundary: await loan('JOB-BOUNDARY', [0]),
        threshold: await loan('JOB-THRESHOLD', [-90]),
      };
    },
    { timeout: 30000, maxWait: 10000 },
  );
  seeded = true;
  const read = (id) =>
    operator.loan.findUniqueOrThrow({
      where: { id },
      include: { schedule: { orderBy: { installmentNumber: 'asc' } } },
    });
  const markers = (id, action) =>
    operator.auditLog.count({
      where: { organizationId: orgId, entityId: id, action },
    });
  function payment(loanId, amount) {
    return {
      clientGeneratedId: randomUUID(),
      loanId,
      amount,
      collectionDate: today.toISOString().slice(0, 10),
      collectedAt: new Date().toISOString(),
      collectionMethod: 'cash',
    };
  }
  checkpoint = 'two workers and payment overlap';
  await parallelChecks([
    jobA.markOverdueInstallments(today),
    jobB.markOverdueInstallments(today),
    payments.recordCollection(
      orgId,
      fixture.staff.id,
      payment(fixture.race.id, 110),
    ),
  ]);
  let actual = await read(fixture.race.id);
  assert.equal(actual.status, 'closed');
  assert.equal(actual.outstandingBalance.toString(), '0');
  assert.equal(actual.schedule[0].status, 'paid');
  assert.equal(actual.schedule[0].dueAmount.toString(), '110');
  assert.ok(
    (await markers(actual.schedule[0].id, 'loan_schedule.overdue')) <= 1,
  );
  assert.equal(await markers(fixture.recovery.id, 'loan.defaulted'), 1);
  assert.equal((await read(fixture.stale.id)).status, 'active');
  assert.equal((await read(fixture.stale.id)).schedule[0].status, 'paid');
  assert.equal((await read(fixture.threshold.id)).status, 'active');
  assert.equal((await read(fixture.boundary.id)).schedule[0].status, 'pending');
  checkpoint = 'defaulted recovery and reversal';
  const recorded = await payments.recordCollection(
    orgId,
    fixture.staff.id,
    payment(fixture.recovery.id, 55),
  );
  await parallelChecks([
    jobA.markOverdueInstallments(today),
    jobB.markOverdueInstallments(today),
  ]);
  assert.equal((await read(fixture.recovery.id)).status, 'defaulted');
  await payments.reverseCollection(
    orgId,
    recorded.collection.id,
    fixture.staff.id,
    'Synthetic scheduled recovery verification',
  );
  assert.equal(
    (await read(fixture.recovery.id)).outstandingBalance.toString(),
    '220',
  );
  checkpoint = 'Indian midnight and 90-day boundary';
  const before = new Date(today.getTime() + 18.5 * 3600000 - 1);
  const after = new Date(before.getTime() + 1);
  await jobA.markOverdueInstallments(before);
  assert.equal((await read(fixture.boundary.id)).schedule[0].status, 'pending');
  await parallelChecks([
    jobA.markOverdueInstallments(after),
    jobB.markOverdueInstallments(after),
  ]);
  actual = await read(fixture.threshold.id);
  assert.equal(actual.status, 'defaulted');
  assert.equal(await markers(actual.id, 'loan.defaulted'), 1);
  assert.equal((await read(fixture.boundary.id)).schedule[0].status, 'overdue');
  checkpoint = 'later defaulted installments and restart';
  await jobB.markOverdueInstallments(date(2));
  await job(runtimeA, tenantA).markOverdueInstallments(date(2));
  actual = await read(fixture.recovery.id);
  assert.equal(actual.status, 'defaulted');
  assert.equal(actual.totalPayable.toString(), '220');
  assert.equal(actual.outstandingBalance.toString(), '220');
  for (const row of actual.schedule) {
    assert.equal(row.status, 'overdue');
    assert.equal(row.dueAmount.toString(), '110');
    assert.equal(await markers(row.id, 'loan_schedule.overdue'), 1);
  }
  assert.equal(await markers(actual.id, 'loan.defaulted'), 1);
  console.log(
    'Scheduled runtime verification passed: two workers, payment overlap, reversal, Indian midnight, exact 90-day threshold, restart, defaulted future rows, unchanged zero-fee totals.',
  );
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)
      ? error.code
      : 'CHECK_FAILED';
  console.error(
    `Scheduled staging verification failed at ${checkpoint} (${code}); no credentials printed.`,
  );
  process.exitCode = 1;
} finally {
  try {
    if (seeded) {
      await operator.$transaction(
        async (tx) => {
          await tx.auditLog.deleteMany({ where: { organizationId: orgId } });
          await tx.collection.deleteMany({ where: { organizationId: orgId } });
          await tx.loanSchedule.deleteMany({
            where: { loan: { organizationId: orgId } },
          });
          await tx.loan.deleteMany({ where: { organizationId: orgId } });
          await tx.loanProduct.deleteMany({ where: { organizationId: orgId } });
          await tx.customer.deleteMany({ where: { organizationId: orgId } });
          await tx.staff.deleteMany({ where: { organizationId: orgId } });
          await tx.organization.delete({ where: { id: orgId } });
        },
        { timeout: 30000, maxWait: 10000 },
      );
      assert.equal(
        await operator.organization.count({ where: { id: orgId } }),
        0,
      );
      console.log('Synthetic scheduled fixtures removed and cleanup verified.');
    }
    try {
      unlinkSync(journal);
    } catch {
      /* No fixture journal exists before seeding starts. */
    }
  } catch {
    console.error(
      'Synthetic scheduled fixture cleanup needs attention; ignored journal retained.',
    );
    process.exitCode = 1;
  }
  await Promise.allSettled([
    operator.$disconnect(),
    runtimeA.onModuleDestroy(),
    runtimeB.onModuleDestroy(),
  ]);
}
