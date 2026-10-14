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
const { LoansService } = require('../dist/modules/loans/loans.service.js');
const {
  LoanProductsService,
} = require('../dist/modules/loan-products/loan-products.service.js');
const operator = operatorFixtureClient(config);
const runtimeA = new PrismaService();
const runtimeB = new PrismaService();
const tenantA = new TenantPrismaService(runtimeA);
const tenantB = new TenantPrismaService(runtimeB);
const notifications = { notify: async () => {} };
const loans = new LoansService(tenantA, notifications, {});
const products = new LoanProductsService(tenantB);
const orgId = randomUUID();
const foreignOrgId = randomUUID();
const ids = Object.fromEntries(
  [
    'branchA',
    'branchB',
    'admin',
    'manager',
    'agentA',
    'agentB',
    'accountant',
    'customerA',
    'customerB',
    'foreignCustomer',
    'product',
    'foreignProduct',
  ].map((name) => [name, randomUUID()]),
);
const journal = new URL(
  `../../.recovery/fixture-loan-preview-${orgId}.json`,
  import.meta.url,
);
const input = {
  customerId: ids.customerA,
  loanProductId: ids.product,
  principalAmount: 100.01,
  tenure: 3,
  estimatedStartDate: '2024-01-31',
};
let seeded = false;
let checkpoint = 'restricted runtime startup';
const countLoans = () =>
  operator.loan.count({ where: { organizationId: orgId } });
const denied = (error) =>
  error?.getStatus?.() === 403 ||
  error?.getStatus?.() === 404 ||
  error?.code === 'P2025';
const preview = (data = input, staffId = ids.admin) =>
  loans.preview(orgId, staffId, data);
const create = (quote, data = input, staffId = ids.admin) =>
  loans.create(orgId, staffId, {
    ...data,
    previewFingerprint: quote.previewFingerprint,
  });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
function gate() {
  let release;
  const promise = new Promise((done) => {
    release = done;
  });
  return { promise, release };
}

try {
  const startup = await Promise.allSettled([
    runtimeA.onModuleInit(),
    runtimeB.onModuleInit(),
  ]);
  assert.ok(startup.every((result) => result.status === 'fulfilled'));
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
  checkpoint = 'synthetic seed';
  await operator.$transaction(
    async (tx) => {
      await tx.organization.createMany({
        data: [
          { id: orgId, name: 'Synthetic loan preview' },
          { id: foreignOrgId, name: 'Synthetic foreign preview' },
        ],
      });
      await tx.branch.createMany({
        data: [
          { id: ids.branchA, organizationId: orgId, name: 'Synthetic A' },
          { id: ids.branchB, organizationId: orgId, name: 'Synthetic B' },
        ],
      });
      for (const [key, role, branchId] of [
        ['admin', 'org_admin', ids.branchA],
        ['manager', 'branch_manager', ids.branchA],
        ['agentA', 'agent', ids.branchA],
        ['agentB', 'agent', ids.branchB],
        ['accountant', 'accountant', ids.branchA],
      ])
        await tx.staff.create({
          data: {
            id: ids[key],
            organizationId: orgId,
            authUserId: randomUUID(),
            role,
            branchId,
            fullName: `Synthetic ${key}`,
            email: `${key}-${orgId}@example.invalid`,
          },
        });
      for (const [key, organizationId, branchId, assignedAgentId] of [
        ['customerA', orgId, ids.branchA, ids.agentA],
        ['customerB', orgId, ids.branchB, ids.agentB],
        ['foreignCustomer', foreignOrgId, null, null],
      ])
        await tx.customer.create({
          data: {
            id: ids[key],
            organizationId,
            branchId,
            assignedAgentId,
            fullName: 'Synthetic preview customer',
            phone: `synthetic-${key}`,
          },
        });
      for (const [key, organizationId] of [
        ['product', orgId],
        ['foreignProduct', foreignOrgId],
      ])
        await tx.loanProduct.create({
          data: {
            id: ids[key],
            organizationId,
            name: 'Synthetic zero-fee preview',
            interestType: 'flat',
            interestRateAnnual: 12.345,
            collectionFrequency: 'monthly',
            minAmount: 0.01,
            maxAmount: 100000,
            minTenure: 1,
            maxTenure: 10000,
          },
        });
    },
    { timeout: 30000, maxWait: 10000 },
  );
  seeded = true;
  checkpoint = 'actual preview/application/disbursement parity';
  let verified = 0;
  for (const interestType of ['flat', 'reducing_balance'])
    for (const collectionFrequency of [
      'daily',
      'weekly',
      'biweekly',
      'monthly',
    ])
      for (const interestRateAnnual of [0, 12.345]) {
        await products.update(
          orgId,
          ids.product,
          { interestType, collectionFrequency, interestRateAnnual },
          ids.admin,
        );
        const before = await countLoans();
        const scheduleBefore = await operator.loanSchedule.count({
          where: { loan: { organizationId: orgId } },
        });
        const quote = await preview();
        assert.equal(await countLoans(), before);
        assert.equal(
          await operator.loanSchedule.count({
            where: { loan: { organizationId: orgId } },
          }),
          scheduleBefore,
        );
        const loan = await create(quote);
        assert.equal(loan.startDate, null);
        assert.equal(loan.totalPayable.toFixed(2), quote.totals.totalPayable);
        assert.equal(
          loan.installmentAmount.toFixed(2),
          quote.totals.firstInstallment,
        );
        assert.equal(
          await operator.loanSchedule.count({ where: { loanId: loan.id } }),
          0,
        );
        await loans.approve(orgId, loan.id, ids.admin);
        const final = await loans.disburse(
          orgId,
          loan.id,
          input.estimatedStartDate,
          ids.admin,
        );
        assert.deepEqual(final.schedule, quote.schedule);
        const saved = await operator.loanSchedule.findMany({
          where: { loanId: loan.id },
          orderBy: { installmentNumber: 'asc' },
        });
        assert.deepEqual(
          saved.map((row) => ({
            installmentNumber: row.installmentNumber,
            dueDate: row.dueDate.toISOString().slice(0, 10),
            principalComponent: row.principalComponent.toNumber(),
            interestComponent: row.interestComponent.toNumber(),
            dueAmount: row.dueAmount.toNumber(),
          })),
          quote.schedule,
        );
        assert.equal(
          final.loan.totalPayable.toFixed(2),
          quote.totals.totalPayable,
        );
        verified++;
      }
  assert.equal(verified, 16);

  checkpoint = 'changed terms and current permissions';
  await products.update(
    orgId,
    ids.product,
    {
      interestType: 'flat',
      collectionFrequency: 'monthly',
      interestRateAnnual: 12.345,
    },
    ids.admin,
  );
  const stale = await preview();
  const beforeChange = await countLoans();
  await products.update(
    orgId,
    ids.product,
    { interestRateAnnual: 15 },
    ids.admin,
  );
  await assert.rejects(
    () => create(stale),
    (error) => error?.getStatus?.() === 409,
  );
  assert.equal(await countLoans(), beforeChange);
  const fresh = await preview();
  assert.notEqual(fresh.previewFingerprint, stale.previewFingerprint);
  const savedContract = await create(fresh);
  await products.update(
    orgId,
    ids.product,
    { interestRateAnnual: 80, collectionFrequency: 'daily' },
    ids.admin,
  );
  await loans.approve(orgId, savedContract.id, ids.admin);
  const shifted = await loans.disburse(
    orgId,
    savedContract.id,
    '2026-02-28',
    ids.admin,
  );
  assert.deepEqual(
    shifted.schedule.map((row) => row.dueAmount),
    fresh.schedule.map((row) => row.dueAmount),
  );
  assert.deepEqual(
    shifted.schedule.map((row) => row.dueDate),
    ['2026-03-28', '2026-04-28', '2026-05-28'],
  );
  assert.equal(shifted.loan.interestRateAnnual.toString(), '15');
  for (const invoke of [
    () => preview(input, ids.accountant),
    () => preview(input, ids.agentB),
    () => preview({ ...input, customerId: ids.customerB }, ids.manager),
    () => preview({ ...input, customerId: ids.foreignCustomer }),
    () => preview({ ...input, loanProductId: ids.foreignProduct }),
  ])
    await assert.rejects(invoke, denied);
  const agentQuote = await preview(input, ids.agentA);
  await operator.customer.update({
    where: { id: ids.customerA, organizationId: orgId },
    data: { assignedAgentId: ids.agentB },
  });
  await assert.rejects(() => preview(input, ids.agentA), denied);
  await assert.rejects(() => create(agentQuote, input, ids.agentA), denied);
  await operator.customer.update({
    where: { id: ids.customerA, organizationId: orgId },
    data: { assignedAgentId: ids.agentA },
  });
  await products.remove(orgId, ids.product, ids.admin);
  await assert.rejects(() => preview(), denied);
  await assert.rejects(() => create(agentQuote), denied);
  await products.update(
    orgId,
    ids.product,
    { isActive: true, interestRateAnnual: 18, collectionFrequency: 'monthly' },
    ids.admin,
  );

  checkpoint = 'product update wins the submission race';
  const oldQuote = await preview();
  const ready = gate();
  const release = gate();
  const update = operator.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM loan_products WHERE id=${ids.product}::uuid AND organization_id=${orgId}::uuid FOR UPDATE`;
      await tx.loanProduct.update({
        where: { id: ids.product, organizationId: orgId },
        data: { interestRateAnnual: 21 },
      });
      ready.release();
      await release.promise;
    },
    { timeout: 30000 },
  );
  void update.catch(() => {});
  await Promise.race([
    ready.promise,
    update.then(() => {
      throw new Error('Update did not hold the product');
    }),
  ]);
  let settled = false;
  const countBeforeRace = await countLoans();
  const attempt = create(oldQuote).finally(() => {
    settled = true;
  });
  void attempt.catch(() => {});
  try {
    await pause(150);
    assert.equal(settled, false);
  } finally {
    release.release();
  }
  const outcomes = await Promise.allSettled([update, attempt]);
  assert.equal(outcomes[0].status, 'fulfilled');
  assert.equal(outcomes[1].status, 'rejected');
  assert.equal(outcomes[1].reason?.getStatus?.(), 409);
  assert.equal(await countLoans(), countBeforeRace);

  checkpoint = 'submission wins the product update race';
  const reviewed = await preview();
  const locked = gate();
  const finish = gate();
  const heldLoans = new LoansService(
    {
      run: (organizationId, action) =>
        tenantA.run(organizationId, (tx) =>
          action(
            new Proxy(tx, {
              get(target, property) {
                if (property === 'loan')
                  return new Proxy(target.loan, {
                    get(model, method) {
                      if (method === 'create')
                        return async (...args) => {
                          locked.release();
                          await finish.promise;
                          return model.create(...args);
                        };
                      const value = model[method];
                      return typeof value === 'function'
                        ? value.bind(model)
                        : value;
                    },
                  });
                const value = target[property];
                return typeof value === 'function' ? value.bind(target) : value;
              },
            }),
          ),
        ),
    },
    notifications,
    {},
  );
  const application = heldLoans.create(orgId, ids.admin, {
    ...input,
    previewFingerprint: reviewed.previewFingerprint,
  });
  void application.catch(() => {});
  await Promise.race([
    locked.promise,
    application.then(() => {
      throw new Error('Application did not hold product');
    }),
  ]);
  let updated = false;
  const competing = products
    .update(orgId, ids.product, { interestRateAnnual: 24 }, ids.admin)
    .finally(() => {
      updated = true;
    });
  void competing.catch(() => {});
  try {
    await pause(150);
    assert.equal(updated, false);
  } finally {
    finish.release();
  }
  const completions = await Promise.allSettled([application, competing]);
  assert.ok(completions.every((result) => result.status === 'fulfilled'));
  assert.equal(completions[0].value.interestRateAnnual.toString(), '21');
  assert.equal(
    completions[0].value.totalPayable.toFixed(2),
    reviewed.totals.totalPayable,
  );

  checkpoint = 'demotion and deactivation';
  await operator.staff.update({
    where: { id: ids.agentA, organizationId: orgId },
    data: { isActive: false },
  });
  await assert.rejects(() => preview(input, ids.agentA), denied);
  await assert.rejects(() => create(reviewed, input, ids.agentA), denied);
  await operator.staff.update({
    where: { id: ids.admin, organizationId: orgId },
    data: { role: 'accountant' },
  });
  await assert.rejects(() => preview(), denied);
  await assert.rejects(() => create(reviewed), denied);
  console.log(
    'Restricted loan preview verified: 16 saved schedule parity cases, frozen terms/different final dates, current scope and both product-update/submission race orders.',
  );
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{1,64}$/.test(error.code)
      ? error.code
      : 'CHECK_FAILED';
  console.error(
    `Staging loan preview failed at ${checkpoint} (${code}); raw diagnostics suppressed.`,
  );
  process.exitCode = 1;
} finally {
  try {
    if (seeded)
      await operator.$transaction(
        async (tx) => {
          for (const organizationId of [orgId, foreignOrgId]) {
            await tx.auditLog.deleteMany({ where: { organizationId } });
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
      /* Failed startup may not create a journal. */
    }
    console.log('Synthetic preview fixtures removed; absence verified.');
  } catch {
    console.error(
      'Synthetic preview cleanup needs attention; journal retained.',
    );
    process.exitCode = 1;
  }
  const shutdown = await Promise.allSettled([
    operator.$disconnect(),
    runtimeA.onModuleDestroy(),
    runtimeB.onModuleDestroy(),
  ]);
  if (shutdown.some((result) => result.status === 'rejected')) {
    console.error('Preview verification client shutdown needs attention.');
    process.exitCode = 1;
  }
}
