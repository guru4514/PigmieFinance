import { createHash } from 'node:crypto';
import { decryptBackup } from './backup-format.util';
import { decodePlatformBundle } from './platform-bundle.util';
import {
  assertBackupObjectKey,
  MAX_RECOVERY_BYTES,
} from './backup-retrieval.util';

export function preparePlatformUpload(
  encrypted: Buffer,
  key: string,
  expectedProject: string,
) {
  if (
    !/^[a-z]{20}$/.test(expectedProject) ||
    encrypted.length < 36 ||
    encrypted.length > MAX_RECOVERY_BYTES
  )
    throw new Error('Unsupported platform upload input');
  // Keep exactly the bytes authenticated here, independent of caller mutation.
  const ciphertext = Buffer.from(encrypted);
  let plaintext: Buffer | undefined;
  try {
    plaintext = decryptBackup(ciphertext, key);
    const bundle = decodePlatformBundle(plaintext);
    if (bundle.projectRef !== expectedProject)
      throw new Error('Platform project mismatch');
    return {
      ciphertext,
      encryptedBytes: ciphertext.length,
      sha256: createHash('sha256').update(ciphertext).digest('hex'),
      capturedAt: bundle.capturedAt,
      projectRef: bundle.projectRef,
    };
  } catch {
    throw new Error('Platform archive authentication or project check failed');
  } finally {
    plaintext?.fill(0);
  }
}

export type PreparedPlatformUpload = ReturnType<typeof preparePlatformUpload>;

/** Acknowledgement is not independent retrieval or restore verification. */
export async function uploadPreparedPlatform(
  archive: PreparedPlatformUpload,
  objectKey: string,
  send: (
    archive: PreparedPlatformUpload,
    objectKey: string,
    signal: AbortSignal,
  ) => Promise<void>,
  timeoutMs = 120_000,
): Promise<'acknowledged' | 'requires-review'> {
  assertBackupObjectKey(objectKey);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000)
    throw new Error('Unsupported platform upload timeout');
  // Reject a modified prepared buffer before constructing the remote request.
  if (
    archive.ciphertext.length !== archive.encryptedBytes ||
    createHash('sha256').update(archive.ciphertext).digest('hex') !==
      archive.sha256
  )
    throw new Error('Prepared ciphertext changed');
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => send(archive, objectKey, abort.signal)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          abort.abort();
          reject(new Error('Platform upload deadline exceeded'));
        }, timeoutMs);
      }),
    ]);
    return 'acknowledged';
  } catch {
    abort.abort();
    // Never delete or retry an ambiguous candidate, including a lost response.
    return 'requires-review';
  } finally {
    if (timer) clearTimeout(timer);
  }
}
