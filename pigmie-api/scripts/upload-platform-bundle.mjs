// Explicit operator transfer only. No environment file, local key file or source DB is read.
import { createRequire } from 'node:module';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readContainedPlatform } from './platform-upload-file.mjs';

const require = createRequire(import.meta.url);
let client;
let attempted = false;
try {
  const [name, mode] = process.argv.slice(2);
  if (process.argv.length !== 4 || !['--check-only', '--upload'].includes(mode))
    throw new Error('Explicit upload mode required');
  const project = process.env.BACKUP_PROJECT_REF;
  const key = process.env.BACKUP_ENCRYPTION_KEY;
  if (!/^[a-z]{20}$/.test(project ?? '') || !/^[a-f0-9]{64}$/i.test(key ?? ''))
    throw new Error('Platform configuration required');
  require('ts-node').register({
    project: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
  });
  const {
    preparePlatformUpload,
    uploadPreparedPlatform,
  } = require('../src/common/utils/platform-upload.util.ts');
  const {
    MAX_RECOVERY_BYTES,
  } = require('../src/common/utils/backup-retrieval.util.ts');
  const workspace = await realpath(
    fileURLToPath(new URL('../../', import.meta.url)),
  );
  const root = join(workspace, '.recovery');
  if ((await realpath(root)) !== root)
    throw new Error('Recovery root link is unsupported');
  const { directory, encrypted } = await readContainedPlatform(
    root,
    name,
    MAX_RECOVERY_BYTES,
  );
  const archive = preparePlatformUpload(encrypted, key, project);
  const evidence = {
    version: 1,
    projectRef: archive.projectRef,
    capturedAt: archive.capturedAt,
    encryptedBytes: archive.encryptedBytes,
    sha256: archive.sha256,
    independentRetrievalVerified: false,
    recoveryVerified: false,
  };
  if (mode === '--check-only') {
    console.log(
      JSON.stringify({
        ...evidence,
        preflightPassed: true,
        remoteRequestSent: false,
      }),
    );
  } else {
    const account = process.env.R2_ACCOUNT_ID;
    const bucket = process.env.R2_BUCKET_NAME;
    if (
      !/^[a-f0-9]{32}$/i.test(account ?? '') ||
      !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket ?? '') ||
      !process.env.R2_ACCESS_KEY_ID ||
      !process.env.R2_SECRET_ACCESS_KEY
    )
      throw new Error('Storage configuration required');
    const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
    const attempt = randomUUID();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const objectKey = `backups/backup-${timestamp}-${attempt}.pgbk`;
    const candidate = {
      ...evidence,
      attempt,
      objectKey,
      preparedAt: new Date().toISOString(),
      destinationSha256: createHash('sha256')
        .update(JSON.stringify([account, bucket]))
        .digest('hex'),
      remoteObjectState: 'requires-review',
    };
    // Must persist before any request; interrupted attempts remain reviewable.
    await writeFile(
      join(directory, `upload-${attempt}.candidate.json`),
      JSON.stringify(candidate),
      { mode: 0o600, flag: 'wx', flush: true },
    );
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${account}.r2.cloudflarestorage.com`,
      maxAttempts: 1,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    });
    const outcome = await uploadPreparedPlatform(
      archive,
      objectKey,
      async (prepared, sentKey, signal) => {
        attempted = true;
        await client.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: sentKey,
            Body: prepared.ciphertext,
            ContentLength: prepared.encryptedBytes,
            ContentType: 'application/octet-stream',
            ContentMD5: createHash('md5')
              .update(prepared.ciphertext)
              .digest('base64'),
            IfNoneMatch: '*',
          }),
          { abortSignal: signal },
        );
      },
    );
    const result = {
      ...candidate,
      outcome,
      completedAt: new Date().toISOString(),
    };
    await writeFile(
      join(directory, `upload-${attempt}.result.json`),
      JSON.stringify(result),
      { mode: 0o600, flag: 'wx', flush: true },
    );
    console.log(JSON.stringify({ ...result, remoteRequestSent: attempted }));
    if (outcome !== 'acknowledged') process.exitCode = 1;
  }
} catch {
  console.error(
    JSON.stringify({
      platformUploadFailed: true,
      remoteRequestSent: attempted,
      remoteObjectState: attempted ? 'requires-review' : 'not-attempted',
      diagnosticsSuppressed: true,
    }),
  );
  process.exitCode = 1;
} finally {
  client?.destroy();
}
