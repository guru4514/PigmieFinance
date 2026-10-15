import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { validateStaging } from './staging.mjs';
import { operatorFixtureClient } from './operator-fixture-client.mjs';

const require = createRequire(import.meta.url);
const originalFetch = globalThis.fetch;
let providerRequests = 0;
globalThis.fetch = () => {
  providerRequests++;
  return Promise.reject(
    new Error('Provider HTTP is not permitted in this database fixture'),
  );
};
let checkpoint = 'configuration';
let operator,
  a,
  b,
  journal,
  cleanupRequired = false;
const org = randomUUID(),
  foreign = randomUUID();
const ids = Object.fromEntries(
  [
    'admin',
    'manager',
    'agentA',
    'agentB',
    'accountant',
    'branchA',
    'branchB',
  ].map((key) => [key, randomUUID()]),
);
const acceptedDenial = (error) =>
  [400, 403, 409].includes(error?.getStatus?.());
const barrier = () => {
  let release;
  const promise = new Promise((done) => {
    release = done;
  });
  return { promise, release };
};
async function main() {
  const config = parse(
    readFileSync(new URL('../.env.staging', import.meta.url)),
  );
  validateStaging(
    config,
    parse(readFileSync(new URL('../.env', import.meta.url))),
  );
  assert.equal(config.STAGING_PROJECT_REF, 'sjelnxrlkrvwjcgqbvre');
  process.env.RUNTIME_DATABASE_URL = config.RUNTIME_DATABASE_URL;
  process.env.SUPABASE_URL = config.SUPABASE_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'dummy-contact-import-fixture';
  process.env.APP_ENV = 'staging';
  const { PrismaService } = require('../dist/prisma/prisma.service.js');
  const {
    TenantPrismaService,
  } = require('../dist/prisma/tenant-prisma.service.js');
  const {
    CustomersService,
  } = require('../dist/modules/customers/customers.service.js');
  const { Prisma } = require('@prisma/client');
  const service = (runtime) =>
    new CustomersService(new TenantPrismaService(runtime), {});
  const replay = process.argv[2] === '--replay-fixture';
  if (replay) {
    assert.equal(process.argv.length, 4);
    assert.match(
      process.argv[3],
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    const saved = JSON.parse(
      readFileSync(
        new URL(
          `../../.recovery/fixture-contact-import-${process.argv[3]}.json`,
          import.meta.url,
        ),
      ),
    );
    assert.equal(saved.kind, 'contact-import-verification');
    assert.equal(saved.syntheticOnly, true);
    assert.equal(saved.organizationIds[0], process.argv[3]);
    a = new PrismaService();
    await a.onModuleInit();
    const preview = await service(a).previewContactImport(
      saved.organizationIds[0],
      saved.input,
      saved.user,
    );
    assert.equal(preview.receipt?.batchId, saved.batchId);
    const result = await service(a).commitContactImport(
      saved.organizationIds[0],
      { ...saved.input, fingerprint: '0'.repeat(64) },
      saved.user,
    );
    assert.equal(result.replayed, true);
    assert.equal(providerRequests, 0);
    console.log(
      JSON.stringify({
        batchId: result.batchId,
        results: result.results,
        replayed: result.replayed,
        providerRequests,
      }),
    );
    return;
  }
  assert.equal(process.argv.length, 2);
  operator = operatorFixtureClient(config);
  a = new PrismaService();
  b = new PrismaService();
  await a.onModuleInit();
  await b.onModuleInit();
  const financialProof = async () => {
    const proof = [];
    for (const table of [
      'loans',
      'loan_schedule',
      'collections',
      'cash_deposits',
      'loan_amendments',
      'audit_logs',
    ]) {
      const excluded =
        table === 'audit_logs'
          ? Prisma.sql`WHERE organization_id NOT IN (${org}::uuid, ${foreign}::uuid)`
          : Prisma.empty;
      proof.push(
        (
          await operator.$queryRaw(
            Prisma.sql`SELECT count(*)::text AS count, md5(COALESCE(string_agg(row_hash,'' ORDER BY row_hash),'')) AS digest FROM (SELECT md5(to_jsonb(t)::text) AS row_hash FROM ${Prisma.raw(table)} t ${excluded}) hashes`,
          )
        )[0],
      );
    }
    return JSON.stringify(proof);
  };
  const before = await financialProof();
  const auditBefore = await operator.auditLog.count();
  const user = {
    type: 'staff',
    id: ids.admin,
    organizationId: org,
    role: 'org_admin',
    branchId: ids.branchA,
  };
  const row = (phone = '001234567890') => ({
    fullName: 'Synthetic import contact',
    phone,
    email: 'import@example.invalid',
    branchId: ids.branchA,
    assignedAgentId: ids.agentA,
  });
  const input = (values = [row()], actor = user) => ({
    kind: 'contacts',
    expectedOrganizationId: org,
    expectedActorId: actor.id,
    rows: values.map((values, index) => ({ row: index + 2, values })),
  });
  const dto = input([row(), row()]);
  mkdirSync(new URL('../../.recovery/', import.meta.url), { recursive: true });
  journal = new URL(
    `../../.recovery/fixture-contact-import-${org}.json`,
    import.meta.url,
  );
  const journalData = {
    kind: 'contact-import-verification',
    syntheticOnly: true,
    organizationIds: [org, foreign],
    ids,
    user,
    input: dto,
  };
  assert.equal(
    await operator.organization.count({
      where: { id: { in: [org, foreign] } },
    }),
    0,
  );
  writeFileSync(journal, JSON.stringify(journalData), {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  });
  cleanupRequired = true;
  checkpoint = 'synthetic contact fixtures';
  assert.equal(
    await operator.organization.count({
      where: { id: { in: [org, foreign] } },
    }),
    0,
  );
  await operator.$transaction(
    async (tx) => {
      await tx.organization.createMany({
        data: [
          { id: org, name: 'Synthetic contact import' },
          { id: foreign, name: 'Synthetic foreign import' },
        ],
      });
      await tx.branch.createMany({
        data: [
          { id: ids.branchA, organizationId: org, name: 'Synthetic A' },
          { id: ids.branchB, organizationId: org, name: 'Synthetic B' },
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
            organizationId: org,
            authUserId: randomUUID(),
            role,
            branchId,
            fullName: 'Synthetic import staff',
            email: `${key}-${org}@example.invalid`,
          },
        });
      await tx.customer.create({
        data: {
          organizationId: foreign,
          fullName: 'Synthetic foreign contact',
          phone: row().phone,
        },
      });
    },
    { timeout: 30000, maxWait: 10000 },
  );
  const sa = service(a),
    sb = service(b);
  checkpoint = 'preview and concurrent original receipt';
  const preview = await sa.previewContactImport(org, dto, user);
  assert.equal(preview.newCount, 1);
  assert.equal(preview.skippedCount, 1);
  const result = await Promise.all([
    sa.commitContactImport(
      org,
      { ...dto, fingerprint: preview.fingerprint },
      user,
    ),
    sb.commitContactImport(
      org,
      { ...dto, fingerprint: preview.fingerprint },
      user,
    ),
  ]);
  assert.deepEqual(result.map((r) => r.replayed).sort(), [false, true]);
  assert.deepEqual(result[0].results, result[1].results);
  assert.equal(
    await operator.customer.count({
      where: { organizationId: org, phone: row().phone },
    }),
    1,
  );
  assert.equal(
    await operator.auditLog.count({
      where: { organizationId: org, id: preview.batchId },
    }),
    1,
  );
  checkpoint = 'independent process replay after lost acknowledgement';
  writeFileSync(
    journal,
    JSON.stringify({ ...journalData, batchId: preview.batchId }),
    { mode: 0o600, flush: true },
  );
  const os = Object.fromEntries(
    ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']
      .filter((name) => process.env[name])
      .map((name) => [name, process.env[name]]),
  );
  const child = JSON.parse(
    execFileSync(
      process.execPath,
      [fileURLToPath(import.meta.url), '--replay-fixture', org],
      {
        env: os,
        encoding: 'utf8',
        timeout: 60000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    ),
  );
  assert.equal(child.replayed, true);
  assert.equal(child.providerRequests, 0);
  assert.deepEqual(child.results, result[0].results);
  checkpoint = 'scope demotion and assignment changes';
  const manager = { ...user, id: ids.manager };
  const other = {
    ...row('001234567891'),
    branchId: ids.branchB,
    assignedAgentId: ids.agentB,
  };
  const forbidden = await sa.previewContactImport(
    org,
    input([other], manager),
    manager,
  );
  assert.equal(forbidden.canCommit, false);
  const next = input([row('001234567892')]);
  const nextPreview = await sa.previewContactImport(org, next, user);
  await operator.staff.update({
    where: { id: ids.admin },
    data: { role: 'accountant' },
  });
  await assert.rejects(
    sa.commitContactImport(
      org,
      { ...next, fingerprint: nextPreview.fingerprint },
      user,
    ),
    acceptedDenial,
  );
  await operator.staff.update({
    where: { id: ids.admin },
    data: { role: 'org_admin' },
  });
  await operator.staff.update({
    where: { id: ids.agentA },
    data: { isActive: false },
  });
  await assert.rejects(
    sa.commitContactImport(
      org,
      { ...next, fingerprint: nextPreview.fingerprint },
      user,
    ),
    acceptedDenial,
  );
  await operator.staff.update({
    where: { id: ids.agentA },
    data: { isActive: true },
  });
  assert.equal(
    await operator.customer.count({
      where: { organizationId: org, phone: next.rows[0].values.phone },
    }),
    0,
  );
  checkpoint = 'actual audit failure rollback';
  const intercepted = (runtime, handler) =>
    new CustomersService(
      {
        run: (organizationId, fn, options) =>
          new TenantPrismaService(runtime).run(
            organizationId,
            (tx) => fn(handler(tx)),
            options,
          ),
      },
      {},
    );
  let auditReached = false;
  const failAudit = intercepted(
    a,
    (tx) =>
      new Proxy(tx, {
        get(target, property) {
          if (property === 'auditLog')
            return new Proxy(target.auditLog, {
              get(delegate, method) {
                if (method === 'create')
                  return () => {
                    auditReached = true;
                    return Promise.reject(
                      new Error('Synthetic audit interruption'),
                    );
                  };
                return Reflect.get(delegate, method);
              },
            });
          return Reflect.get(target, property);
        },
      }),
  );
  await assert.rejects(
    failAudit.commitContactImport(
      org,
      { ...next, fingerprint: nextPreview.fingerprint },
      user,
    ),
  );
  assert.equal(auditReached, true);
  assert.equal(
    await operator.customer.count({
      where: { organizationId: org, phone: next.rows[0].values.phone },
    }),
    0,
  );
  checkpoint = 'concurrent legacy writer and whole batch rollback';
  const raced = input(
    Array.from({ length: 51 }, (_, index) => row(String(400000000000 + index))),
  );
  const reviewed = await sa.previewContactImport(org, raced, user);
  const reached = barrier(),
    resume = barrier();
  let firstCreated = false;
  const racing = intercepted(
    a,
    (tx) =>
      new Proxy(tx, {
        get(target, property) {
          if (property === 'customer')
            return new Proxy(target.customer, {
              get(delegate, method) {
                if (method === 'createMany')
                  return async (args) => {
                    if (
                      args.data.some(
                        (row) => row.phone === raced.rows[50].values.phone,
                      )
                    ) {
                      reached.release();
                      await resume.promise;
                    }
                    const created = await delegate.createMany(args);
                    if (
                      args.data.some(
                        (row) => row.phone === raced.rows[0].values.phone,
                      )
                    )
                      firstCreated = true;
                    return created;
                  };
                return Reflect.get(delegate, method);
              },
            });
          return Reflect.get(target, property);
        },
      }),
  );
  const pending = racing.commitContactImport(
    org,
    { ...raced, fingerprint: reviewed.fingerprint },
    user,
  );
  const settled = pending.then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error }),
  );
  let waitTimer;
  try {
    await Promise.race([
      reached.promise,
      settled.then(() => {
        throw new Error('Import ended before the controlled race point');
      }),
      new Promise((_, reject) => {
        waitTimer = setTimeout(
          () => reject(new Error('Controlled race deadline exceeded')),
          20000,
        );
      }),
    ]);
    assert.equal(firstCreated, true);
    await operator.customer.create({
      data: { ...row(raced.rows[50].values.phone), organizationId: org },
    });
  } finally {
    clearTimeout(waitTimer);
    resume.release();
    await settled;
  }
  const outcome = await settled;
  assert.equal(outcome.ok, false);
  assert.ok(acceptedDenial(outcome.error));
  assert.equal(
    await operator.customer.count({
      where: { organizationId: org, phone: raced.rows[0].values.phone },
    }),
    0,
  );
  assert.equal(
    await operator.auditLog.count({
      where: { organizationId: org, id: reviewed.batchId },
    }),
    0,
  );
  checkpoint = 'maximum bounded contact batch';
  const maximum = input(
    Array.from({ length: 200 }, (_, index) =>
      row(String(500000000000 + index)),
    ),
  );
  const maxPreview = await sa.previewContactImport(org, maximum, user);
  assert.equal(maxPreview.newCount, 200);
  const maxResult = await sa.commitContactImport(
    org,
    { ...maximum, fingerprint: maxPreview.fingerprint },
    user,
  );
  assert.equal(maxResult.successCount, 200);
  assert.equal(
    await operator.customer.count({
      where: {
        organizationId: org,
        phone: { in: maximum.rows.map((row) => row.values.phone) },
      },
    }),
    200,
  );
  checkpoint = 'source financial preservation';
  assert.equal(providerRequests, 0);
  assert.equal(await financialProof(), before);
  assert.equal(
    await operator.auditLog.count({
      where: { organizationId: { notIn: [org, foreign] } },
    }),
    auditBefore,
  );
  console.log(
    JSON.stringify({
      previewVerified: true,
      concurrentSingleCommit: true,
      independentProcessReplay: true,
      currentRoleAndAssignmentChecks: true,
      auditRollback: true,
      concurrentUniqueRollback: true,
      maximumBatchVerified: true,
      originalFinancialAndAuditRowsUnchanged: true,
      providerRequests,
      financialImportsEnabled: false,
    }),
  );
}

try {
  await main();
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^P\d{4}$/.test(error.code)
      ? error.code
      : 'verification-failed';
  console.error(
    `Contact import staging check failed at ${checkpoint} (${code}); values and provider/database diagnostics suppressed.`,
  );
  process.exitCode = 1;
} finally {
  if (cleanupRequired && operator) {
    try {
      const names = new Map([
        [org, 'Synthetic contact import'],
        [foreign, 'Synthetic foreign import'],
      ]);
      const owned = await operator.organization.findMany({
        where: { id: { in: [org, foreign] } },
        select: { id: true, name: true },
      });
      assert.ok(owned.every((row) => row.name === names.get(row.id)));
      const scoped = { organizationId: { in: [org, foreign] } };
      assert.equal(await operator.loan.count({ where: scoped }), 0);
      assert.equal(await operator.collection.count({ where: scoped }), 0);
      await operator.$transaction(
        async (tx) => {
          await tx.auditLog.deleteMany({ where: scoped });
          await tx.customer.deleteMany({ where: scoped });
          await tx.staff.deleteMany({ where: scoped });
          await tx.branch.deleteMany({ where: scoped });
          await tx.organization.deleteMany({
            where: { id: { in: [org, foreign] } },
          });
        },
        { timeout: 30000, maxWait: 10000 },
      );
      assert.equal(
        await operator.organization.count({
          where: { id: { in: [org, foreign] } },
        }),
        0,
      );
      assert.equal(await operator.customer.count({ where: scoped }), 0);
      assert.equal(await operator.auditLog.count({ where: scoped }), 0);
      unlinkSync(journal);
      console.log('Synthetic import fixtures removed; absence verified.');
    } catch {
      console.error(
        'Contact import fixture cleanup requires review; exact journal retained.',
      );
      process.exitCode = 1;
    }
  }
  const shutdown = await Promise.allSettled([
    operator?.$disconnect(),
    a?.onModuleDestroy(),
    b?.onModuleDestroy(),
  ]);
  if (shutdown.some((result) => result.status === 'rejected')) {
    console.error('Contact import test connection shutdown requires review.');
    process.exitCode = 1;
  }
  globalThis.fetch = originalFetch;
}
