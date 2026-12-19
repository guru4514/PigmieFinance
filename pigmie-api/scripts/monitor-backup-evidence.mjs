import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { createHash } from 'node:crypto';

// Only consume a retained result from the separate off-site verifier. No writer,
// application or decryption credentials belong in the monitoring process.
export function assessBackupEvidence(root, name, projectRef, now = Date.now()) {
  const unverified = [
    { component: 'backup', code: 'OFFSITE_BACKUP_UNVERIFIED' },
  ];
  try {
    if (
      !/^offsite-[a-f0-9-]{36}$/.test(name ?? '') ||
      !/^[a-z0-9]{20}$/.test(projectRef ?? '')
    )
      return unverified;
    const directory = realpathSync(join(root, name));
    if (directory !== join(root, name) || !directory.startsWith(root + sep))
      return unverified;
    const receiptPath = join(directory, 'verification.json');
    const archivePath = join(directory, 'application.pgbk');
    if (
      realpathSync(receiptPath) !== receiptPath ||
      realpathSync(archivePath) !== archivePath
    )
      return unverified;
    if (statSync(receiptPath).size > 4096) return unverified;
    const receipt = JSON.parse(readFileSync(receiptPath, 'utf8'));
    const size = statSync(archivePath).size;
    if (
      receipt.version !== 1 ||
      receipt.source !== 'offsite' ||
      receipt.authenticatedProjectRef !== projectRef ||
      receipt.archiveAuthenticated !== true ||
      receipt.postgresArchiveParsed !== true ||
      !/^[a-f0-9]{64}$/.test(receipt.sha256 ?? '') ||
      !Number.isSafeInteger(receipt.encryptedBytes) ||
      receipt.encryptedBytes !== size ||
      size < 36 ||
      size > 256 * 1024 * 1024
    )
      return unverified;
    const verified = Date.parse(receipt.verifiedAt);
    const uploaded = Date.parse(receipt.objectLastModified);
    if (
      !Number.isFinite(verified) ||
      !Number.isFinite(uploaded) ||
      uploaded > verified ||
      verified > now
    )
      return unverified;
    if (
      createHash('sha256').update(readFileSync(archivePath)).digest('hex') !==
      receipt.sha256
    )
      return unverified;
    return now - uploaded > 30 * 60 * 60_000 ||
      now - verified > 30 * 60 * 60_000
      ? [{ component: 'backup', code: 'BACKUP_STALE' }]
      : [];
  } catch {
    return unverified;
  }
}
