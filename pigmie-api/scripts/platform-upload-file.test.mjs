import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readContainedPlatform } from './platform-upload-file.mjs';

const name = 'platform-11111111-1111-4111-8111-111111111111';
test('reads contained bounded ciphertext without reading adjacent local keys', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pigmie-upload-file-'));
  try {
    await mkdir(join(root, name));
    await writeFile(join(root, name, '.env.local'), 'must not be consumed');
    const bytes = Buffer.alloc(60, 7);
    await writeFile(join(root, name, 'platform.pgbk'), bytes);
    const result = await readContainedPlatform(root, name, 100);
    assert.deepEqual(result.encrypted, bytes);
    for (const input of [
      '../' + name,
      name + '/..',
      'offsite-' + name,
      'platform-invalid',
    ])
      await assert.rejects(readContainedPlatform(root, input, 100));
    await assert.rejects(readContainedPlatform(root, name, 50));
    await assert.rejects(readContainedPlatform(root, name, NaN));
    await writeFile(join(root, name, 'platform.pgbk'), Buffer.alloc(35));
    await assert.rejects(readContainedPlatform(root, name, 100));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('rejects a linked artifact directory outside the recovery root', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pigmie-upload-link-'));
  const outside = await mkdtemp(join(tmpdir(), 'pigmie-upload-outside-'));
  try {
    await writeFile(join(outside, 'platform.pgbk'), Buffer.alloc(60));
    await symlink(
      outside,
      join(root, name),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await assert.rejects(readContainedPlatform(root, name, 100));
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
