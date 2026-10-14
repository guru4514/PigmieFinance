import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  realpathSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { assessBackupEvidence } from './monitor-backup-evidence.mjs';
const now = Date.parse('2026-10-15T12:00:00Z');
const unverified = [{ component: 'backup', code: 'OFFSITE_BACKUP_UNVERIFIED' }];
function fixture(work) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pigmie-monitor-')));
  const name = 'offsite-11111111-1111-4111-8111-111111111111';
  const directory = join(root, name);
  mkdirSync(directory);
  const archive = Buffer.alloc(40, 1);
  const receipt = {
    version: 1,
    source: 'offsite',
    authenticatedProjectRef: 'aaaaaaaaaaaaaaaaaaaa',
    archiveAuthenticated: true,
    postgresArchiveParsed: true,
    encryptedBytes: archive.length,
    sha256: createHash('sha256').update(archive).digest('hex'),
    verifiedAt: new Date(now - 1000).toISOString(),
    objectLastModified: new Date(now - 2000).toISOString(),
  };
  const save = () => {
    writeFileSync(join(directory, 'application.pgbk'), archive);
    writeFileSync(
      join(directory, 'verification.json'),
      JSON.stringify(receipt),
    );
  };
  try {
    save();
    work({ root, name, directory, receipt, archive, save });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
test('requires separate retained off-site evidence, never a local export or absent configuration', () => {
  fixture(({ root }) => {
    for (const name of [
      undefined,
      '../escape',
      'platform-11111111-1111-4111-8111-111111111111',
    ])
      assert.deepEqual(
        assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
        unverified,
      );
  });
});
test('requires authenticated parser success and exact retained encrypted content', () => {
  fixture(({ root, name, receipt, archive, save }) => {
    assert.deepEqual(
      assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
      [],
    );
    receipt.archiveAuthenticated = false;
    save();
    assert.deepEqual(
      assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
      unverified,
    );
    receipt.archiveAuthenticated = true;
    archive[0] = 2;
    save();
    assert.deepEqual(
      assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
      unverified,
    );
  });
});
test('detects stale uploads even when retrieval is recent and rejects impossible time evidence', () => {
  fixture(({ root, name, receipt, save }) => {
    receipt.objectLastModified = new Date(now - 31 * 3600000).toISOString();
    save();
    assert.deepEqual(
      assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
      [{ component: 'backup', code: 'BACKUP_STALE' }],
    );
    for (const time of [null, 'invalid', new Date(now + 1000).toISOString()]) {
      receipt.objectLastModified = time;
      save();
      assert.deepEqual(
        assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
        unverified,
      );
    }
  });
});
test('does not report healthy if receipt or encrypted file is truncated or missing', () => {
  fixture(({ root, name, directory }) => {
    writeFileSync(join(directory, 'verification.json'), '{');
    assert.deepEqual(
      assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
      unverified,
    );
    rmSync(join(directory, 'application.pgbk'));
    assert.deepEqual(
      assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
      unverified,
    );
  });
});
test('cannot clear a project warning using a different project or an unbound database archive', () => {
  fixture(({ root, name, receipt, save }) => {
    for (const project of ['bbbbbbbbbbbbbbbbbbbb', null, undefined]) {
      receipt.authenticatedProjectRef = project;
      save();
      assert.deepEqual(
        assessBackupEvidence(root, name, 'aaaaaaaaaaaaaaaaaaaa', now),
        unverified,
      );
    }
  });
});
