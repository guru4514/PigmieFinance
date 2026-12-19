import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checksumKind, inspectHistory } from './check-migration-history.mjs';

const hash = (script) => createHash('sha256').update(script).digest('hex');
const script = '-- migration\nSELECT 1;\n';
const file = { name: '0001_fixture', script };
const row = {
  migration_name: file.name,
  checksum: hash(script),
  finished_at: new Date(),
  rolled_back_at: null,
};

test('distinguishes exact bytes and Prisma line-ending compatibility', () => {
  assert.equal(checksumKind(script, hash(script)), 'exact');
  const crlf = script.replace(/\n/g, '\r\n');
  assert.equal(
    checksumKind(crlf, hash(script)),
    'prisma-line-ending-compatible',
  );
  assert.equal(
    checksumKind(script, hash(crlf)),
    'prisma-line-ending-compatible',
  );
  // Prisma expands LF directly, including an existing CRLF sequence.
  assert.equal(
    checksumKind(crlf, hash(crlf.replace(/\n/g, '\r\n'))),
    'prisma-line-ending-compatible',
  );
});

test('recognizes only Prisma legacy unpadded hex formatting', () => {
  const old = [...createHash('sha256').update(script).digest()]
    .map((byte) => byte.toString(16))
    .join('');
  assert.ok(old.length < 64);
  assert.equal(checksumKind(script, old), 'prisma-legacy-compatible');
  for (const value of ['', null, 'modified', hash(script).toUpperCase()])
    assert.equal(checksumKind(script, value), 'unmatched');
});

test('rejects content, comments, BOM and final-newline changes', () => {
  for (const modified of [
    script.replace('1', '2'),
    script.replace('-- migration', '-- changed'),
    '\ufeff' + script,
    script.trimEnd(),
    script + '\n',
    script.replace('SELECT', ' SELECT'),
  ])
    assert.equal(checksumKind(modified, hash(script)), 'unmatched');
});

test('line-ending compatibility never claims exact history', () => {
  const result = inspectHistory(
    [{ ...file, script: script.replace(/\n/g, '\r\n') }],
    [row],
  );
  assert.equal(result.exactHistoryMatches, false);
  assert.equal(result.prismaCompatibleHistory, true);
  assert.equal(inspectHistory([file], [row]).exactHistoryMatches, true);
});

test('missing, duplicate, unknown, incomplete and rolled-back rows fail closed', () => {
  assert.equal(inspectHistory([], []).exactHistoryMatches, false);
  for (const rows of [
    [],
    [row, row],
    [row, { ...row, migration_name: 'unknown' }],
    [{ ...row, finished_at: null }],
    [{ ...row, rolled_back_at: new Date() }],
    [{ ...row, checksum: hash('different') }],
  ]) {
    const result = inspectHistory([file], rows);
    assert.equal(result.exactHistoryMatches, false);
    assert.equal(result.prismaCompatibleHistory, false);
    assert.equal(JSON.stringify(result).includes(row.checksum), false);
    assert.equal(JSON.stringify(result).includes('unknown'), false);
  }
});
