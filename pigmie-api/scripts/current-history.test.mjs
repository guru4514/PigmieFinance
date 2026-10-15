import test from 'node:test';
import assert from 'node:assert/strict';
import { exactCurrentHistory } from './deploy-runtime-isolation.mjs';
import { migrationEvidence } from './baseline-reconciliation.mjs';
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
  assert.equal(
    (await exactCurrentHistory(client(records))).length,
    records.length,
  );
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
