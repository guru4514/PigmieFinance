import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
require('ts-node').register({
  project: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
});
const {
  encodePlatformBundle,
} = require('../src/common/utils/platform-bundle.util.ts');
const {
  encryptedBackupStream,
} = require('../src/common/utils/backup-format.util.ts');
const workspace = fileURLToPath(new URL('../../', import.meta.url));
const recovery = join(workspace, '.recovery');

test(
  'CLI persists candidates before sending and distinguishes acknowledgement from recovery',
  { timeout: 120000 },
  async () => {
    const name = `platform-${randomUUID()}`;
    const directory = join(recovery, name);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    try {
      const key = randomBytes(32).toString('hex');
      const project = 'abcdefghijklmnopqrst';
      const bundle = encodePlatformBundle({
        projectRef: project,
        capturedAt: '2026-10-15T00:00:00.000Z',
        database: Buffer.from('PGDMP synthetic database'),
        objects: [],
        bucketSettings: [],
        extensions: [],
      });
      const chunks = [];
      for await (const bytes of Readable.from([bundle]).pipe(
        encryptedBackupStream(key),
      ))
        chunks.push(bytes);
      const ciphertext = Buffer.concat(chunks);
      await writeFile(join(directory, 'platform.pgbk'), ciphertext, {
        mode: 0o600,
      });
      // Test-only SDK substitution. Every request is handled locally; no socket is opened.
      const preload = join(directory, 'sdk-fixture.cjs');
      await writeFile(
        preload,
        `
const Module = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const original = Module._load;
const promises = require('node:fs/promises');
const originalWrite = promises.writeFile;
promises.writeFile = function(file, ...args) {
  if ((process.env.FIXTURE_JOURNAL_FAILURE === 'candidate' && String(file).endsWith('.candidate.json')) ||
      (process.env.FIXTURE_JOURNAL_FAILURE === 'result' && String(file).endsWith('.result.json')))
    return Promise.reject(new Error('private disk failure'));
  return originalWrite.call(this, file, ...args);
};
require('node:module').syncBuiltinESMExports();
Module._load = function(name, ...rest) {
  if (name !== '@aws-sdk/client-s3') return original.call(this, name, ...rest);
  return {
    PutObjectCommand: class { constructor(input) { this.input = input; } },
    S3Client: class {
      constructor(options) { assert.equal(options.maxAttempts, 1); }
      send(command, options) {
        const input = command.input;
        assert.equal(input.IfNoneMatch, '*');
        assert.equal(input.ContentLength, input.Body.length);
        assert.equal(input.ContentMD5, crypto.createHash('md5').update(input.Body).digest('base64'));
        assert.equal(input.Body.subarray(0,8).toString(), 'PGMBK002');
        assert.equal(options.abortSignal.aborted, false);
        const directory = __dirname;
        const candidate = fs.readdirSync(directory).filter(n => n.endsWith('.candidate.json')).map(n => JSON.parse(fs.readFileSync(path.join(directory,n)))).find(c => c.objectKey === input.Key);
        assert.ok(candidate);
        assert.equal(candidate.remoteObjectState, 'requires-review');
        assert.equal(candidate.recoveryVerified, false);
        fs.appendFileSync(path.join(directory,'transport.jsonl'), JSON.stringify({key:input.Key, conditional:true, candidatePresent:true})+'\\n');
        return process.env.FIXTURE_UPLOAD_FAILURE === 'true' ? Promise.reject(new Error('private transport detail')) : Promise.resolve({});
      }
      destroy() {}
    }
  };
};
`,
        { mode: 0o600 },
      );
      const inherited = Object.fromEntries(
        ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']
          .filter((name) => process.env[name])
          .map((name) => [name, process.env[name]]),
      );
      const environment = {
        ...inherited,
        BACKUP_PROJECT_REF: project,
        BACKUP_ENCRYPTION_KEY: key,
        R2_ACCOUNT_ID: '1'.repeat(32),
        R2_BUCKET_NAME: 'synthetic-backup',
        R2_ACCESS_KEY_ID: 'synthetic-access',
        R2_SECRET_ACCESS_KEY: 'synthetic-secret',
      };
      const run = (args, extra = {}) =>
        spawnSync(
          process.execPath,
          [
            '--require',
            preload,
            'pigmie-api/scripts/upload-platform-bundle.mjs',
            ...args,
          ],
          {
            cwd: workspace,
            env: { ...environment, ...extra },
            encoding: 'utf8',
            timeout: 45000,
            windowsHide: true,
          },
        );
      const accepted = run([name, '--upload']);
      assert.equal(accepted.status, 0);
      const result = JSON.parse(accepted.stdout);
      assert.equal(result.outcome, 'acknowledged');
      assert.equal(result.independentRetrievalVerified, false);
      assert.equal(result.recoveryVerified, false);
      const failed = run([name, '--upload'], {
        FIXTURE_UPLOAD_FAILURE: 'true',
      });
      assert.equal(failed.status, 1);
      assert.equal(JSON.parse(failed.stdout).outcome, 'requires-review');
      assert.equal(failed.stdout.includes('private transport detail'), false);
      assert.equal(failed.stderr.includes('private transport detail'), false);
      const journalFailed = run([name, '--upload'], {
        FIXTURE_JOURNAL_FAILURE: 'candidate',
      });
      assert.equal(journalFailed.status, 1);
      assert.equal(JSON.parse(journalFailed.stderr).remoteRequestSent, false);
      const resultFailed = run([name, '--upload'], {
        FIXTURE_JOURNAL_FAILURE: 'result',
      });
      assert.equal(resultFailed.status, 1);
      assert.equal(
        JSON.parse(resultFailed.stderr).remoteObjectState,
        'requires-review',
      );
      assert.equal(resultFailed.stderr.includes('private disk failure'), false);
      const checked = run([name, '--check-only']);
      assert.equal(checked.status, 0);
      assert.equal(JSON.parse(checked.stdout).remoteRequestSent, false);
      const requests = (
        await readFile(join(directory, 'transport.jsonl'), 'utf8')
      )
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      assert.equal(requests.length, 3);
      assert.notEqual(requests[0].key, requests[1].key);
      const files = await readdir(directory);
      assert.equal(
        files.filter((name) => name.endsWith('.candidate.json')).length,
        3,
      );
      assert.equal(
        files.filter((name) => name.endsWith('.result.json')).length,
        2,
      );
      assert.deepEqual(
        await readFile(join(directory, 'platform.pgbk')),
        ciphertext,
      );
    } finally {
      // Only this test's checked UUID directory; never remove retained real archives.
      assert.equal(directory, join(recovery, name));
      assert.match(name, /^platform-[a-f0-9-]{36}$/);
      await rm(directory, { recursive: true, force: true });
    }
  },
);
