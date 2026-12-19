import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { migrationEvidence } from './baseline-reconciliation.mjs';
import { configuration, connection } from './deploy-runtime-isolation.mjs';

// Diagnostic compatibility only; exactCurrentHistory remains the release gate.
// Mirrors Prisma engine e922089b7d7502aff4249d5da3420f6fa55fc6ad/checksum.rs.
export function checksumKind(script, stored) {
  if (typeof stored !== 'string' || !/^[0-9a-f]{32,64}$/.test(stored))
    return 'unmatched';
  const variants = [
    script,
    script.replace(/\r\n/g, '\n'),
    script.replace(/\n/g, '\r\n'),
  ];
  for (const [index, candidate] of variants.entries()) {
    const bytes = createHash('sha256').update(candidate).digest();
    const checksum =
      stored.length === 64
        ? bytes.toString('hex')
        : [...bytes].map((byte) => byte.toString(16)).join('');
    if (checksum === stored)
      return stored.length !== 64
        ? 'prisma-legacy-compatible'
        : index === 0
          ? 'exact'
          : 'prisma-line-ending-compatible';
  }
  return 'unmatched';
}

export function inspectHistory(files, rows) {
  const expectedNames = new Set(files.map((file) => file.name));
  const migrations = files.map((file) => {
    const matching = rows.filter((row) => row.migration_name === file.name);
    const row = matching.length === 1 ? matching[0] : undefined;
    return {
      name: file.name,
      rowCount: matching.length,
      completed: Boolean(row?.finished_at && !row.rolled_back_at),
      checksum: row ? checksumKind(file.script, row.checksum) : 'unmatched',
    };
  });
  const unexpectedRows = rows.filter(
    (row) => !expectedNames.has(row.migration_name),
  ).length;
  const complete =
    files.length > 0 &&
    !unexpectedRows &&
    migrations.every((row) => row.rowCount === 1 && row.completed);
  return {
    exactHistoryMatches:
      complete && migrations.every((row) => row.checksum === 'exact'),
    prismaCompatibleHistory:
      complete && migrations.every((row) => row.checksum !== 'unmatched'),
    unexpectedRows,
    migrations,
  };
}

async function main() {
  let client;
  try {
    if (
      process.argv.length !== 3 ||
      !['--staging', '--development'].includes(process.argv[2])
    )
      throw new Error('Invalid diagnostic mode');
    const mode = process.argv[2];
    const { config, ref } = configuration(mode);
    const files = migrationEvidence().map((file) => ({
      name: file.name,
      script: readFileSync(
        new URL(
          `../prisma/migrations/${file.name}/migration.sql`,
          import.meta.url,
        ),
        'utf8',
      ),
    }));
    client = connection(config.DIRECT_URL, ref);
    await client.connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL statement_timeout = '5000ms'");
    const { rows } = await client.query(
      'SELECT migration_name,checksum,finished_at,rolled_back_at FROM public._prisma_migrations ORDER BY migration_name',
    );
    const result = inspectHistory(files, rows);
    await client.query('ROLLBACK');
    console.log(JSON.stringify({ environment: mode.slice(2), ...result }));
    // Compatibility is evidence, not permission to bypass the exact gate.
    if (!result.exactHistoryMatches) process.exitCode = 1;
  } catch {
    console.error(
      'Migration history diagnostic failed; no history was changed.',
    );
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
