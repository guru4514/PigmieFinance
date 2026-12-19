import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exactCurrentHistory, exactHistory } from './deploy-runtime-isolation.mjs';
import { migrationEvidence, reconcileBaseline } from './baseline-reconciliation.mjs';
import {
  EXPECTED_APP_TABLE_COUNT,
  EXPECTED_STAGING_MIGRATIONS,
  stripTransactionBoundary,
} from './check-staging-migrations.mjs';
import { classifyIndexCheckHistory } from './check-staging-indexes.mjs';
const rows = () =>
  migrationEvidence().map((f) => ({
    migration_name: f.name,
    checksum: f.checksum,
    finished_at: new Date(),
    rolled_back_at: null,
  }));
const client = (records) => ({ query: async () => ({ rows: records }) });
test('current-state verification includes all later migrations with exact checksums', async () => {
  const records = rows();
  assert.equal(records.length, 11);
  assert.equal(
    (await exactCurrentHistory(client(records))).length,
    records.length,
  );
});
test('exactHistory verifies 8 pre-0009 migrations or full 11-migration chain', async () => {
  const records = rows();
  assert.equal((await exactHistory(client(records.slice(0, 8)), false)).length, 8);
  await assert.rejects(exactHistory(client(records.slice(0, 9)), false));
  assert.equal((await exactHistory(client(records), true)).length, 11);
  await assert.rejects(exactHistory(client(records.slice(0, 10)), true));
});
test('rejects changed checksums rather than merely accepting a newer migration count', async () => {
  const records = rows();
  records.at(-1).checksum = 'modified';
  await assert.rejects(exactCurrentHistory(client(records)));
});
test('rejects missing or extra history rows', async () => {
  const records = rows();
  await assert.rejects(exactCurrentHistory(client(records.slice(0, -1))));
  await assert.rejects(exactCurrentHistory(client([...records, records[0]])));
});
test('rejects unfinished or rolled-back migrations', async () => {
  for (const state of [{ finished_at: null }, { rolled_back_at: new Date() }]) {
    const records = rows();
    Object.assign(records.at(-1), state);
    await assert.rejects(exactCurrentHistory(client(records)));
  }
});
test('staging migration dry-run tracks all 11 migrations and 16 tables without breaking PL/pgSQL BEGIN', () => {
  assert.equal(EXPECTED_STAGING_MIGRATIONS.length, 11);
  assert.equal(EXPECTED_APP_TABLE_COUNT, 16);
  assert.deepEqual(
    migrationEvidence().map((row) => row.name),
    EXPECTED_STAGING_MIGRATIONS,
  );
  for (const name of EXPECTED_STAGING_MIGRATIONS.slice(2)) {
    const raw = readFileSync(
      new URL(`../prisma/migrations/${name}/migration.sql`, import.meta.url),
      'utf8',
    );
    const stripped = stripTransactionBoundary(raw);
    assert.equal(/^(?:BEGIN|COMMIT);\s*$/m.test(stripped), false);
    if (raw.includes('DO $$')) assert.ok(stripped.includes('BEGIN'));
  }
});
test('staging index classification accepts pre-0004 or full 11-migration history only', () => {
  const names = migrationEvidence().map((row) => row.name);
  assert.equal(
    classifyIndexCheckHistory(names.slice(0, 3), names),
    'pre-index-rehearsal',
  );
  assert.equal(classifyIndexCheckHistory(names, names), 'current-verified');
  assert.throws(() => classifyIndexCheckHistory(names.slice(0, 10), names));
});
test('reconcileBaseline adopts all 11 current migrations', async () => {
  const expected = {
    columns: [],
    constraints: [],
    indexes: [],
    policies: [],
    rls: [],
    enums: [],
    functions: [],
    triggers: [],
  };
  const originalHistory = [
    {
      id: 'orig-1',
      checksum: 'abc',
      finished_at: new Date(),
      migration_name: '0001_init',
      rolled_back_at: null,
    },
  ];
  const inserted = [];
  const mockClient = {
    query: async (sql, params) => {
      if (sql.includes('FROM pg_tables')) return { rows: [] };
      if (sql.includes('FROM public._prisma_migrations ORDER BY id'))
        return { rows: originalHistory };
      if (sql.includes('FROM pigmie_migration_evidence.original_history'))
        return { rows: originalHistory };
      if (sql.includes('bool_or(has_table_privilege'))
        return { rows: [{ permitted: false }] };
      if (sql.startsWith('INSERT INTO public._prisma_migrations'))
        inserted.push(params[2]);
      return { rows: [] };
    },
  };
  const result = await reconcileBaseline(mockClient, expected);
  assert.equal(result.baselineAdopted, 11);
  assert.deepEqual(inserted, EXPECTED_STAGING_MIGRATIONS);
});
