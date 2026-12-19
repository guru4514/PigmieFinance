import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { parse } from 'dotenv';
import pg from 'pg';
import { validateStaging } from './staging.mjs';
import { migrationEvidence } from './baseline-reconciliation.mjs';

export const PRE_INDEX_MIGRATIONS = [
  '0001_init',
  '0002_staff_totp_secret',
  '0003_align_application_schema',
];

export const FINANCIAL_QUERY_INDEXES = [
  'collections_organization_id_collection_date_status_idx',
  'loan_schedule_loan_id_status_due_date_idx',
];

export const QUERY_AND_APPROVAL_INDEXES = [
  'idx_customers_org_branch',
  'idx_loans_product',
  'idx_collections_org_status_reversed_at',
  'idx_deposits_org_status_date',
  'idx_deposits_agent_status_date',
  'idx_documents_org_entity',
  'documents_organization_id_file_path_key',
  'idx_audit_org_created',
  'idx_approval_requests_org_status_created',
  'idx_approval_requests_org_entity',
  'idx_approval_requests_submitted_by',
  'idx_approval_requests_reviewed_by',
  'approval_requests_pending_unique_idx',
];

export const CURRENT_STAGING_INDEXES = [
  ...FINANCIAL_QUERY_INDEXES,
  'idx_operation_job_name_started',
  ...QUERY_AND_APPROVAL_INDEXES,
];

export function classifyIndexCheckHistory(appliedNames, expectedNames) {
  assert.equal(expectedNames.length, 11);
  if (
    appliedNames.length === PRE_INDEX_MIGRATIONS.length &&
    appliedNames.every((name, index) => name === PRE_INDEX_MIGRATIONS[index])
  ) {
    return 'pre-index-rehearsal';
  }
  assert.deepEqual(appliedNames, expectedNames);
  return 'current-verified';
}

async function run() {
  const config = parse(
    readFileSync(new URL('../.env.staging', import.meta.url)),
  );
  validateStaging(
    config,
    parse(readFileSync(new URL('../.env', import.meta.url))),
  );
  assert.equal(config.STAGING_PROJECT_REF, 'sjelnxrlkrvwjcgqbvre');
  const direct = new URL(config.DIRECT_URL);
  for (const key of ['sslmode', 'sslaccept', 'sslcert', 'sslrootcert', 'sslkey'])
    direct.searchParams.delete(key);
  const client = new pg.Client({
    connectionString: direct.toString(),
    ssl: {
      rejectUnauthorized: true,
      ca: readFileSync(
        new URL('../prisma/supabase-ca.crt', import.meta.url),
        'utf8',
      ),
    },
    connectionTimeoutMillis: 10000,
    statement_timeout: 30000,
  });
  try {
    await client.connect();
    await client.query('BEGIN');
    const history = await client.query(
      'SELECT migration_name FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name',
    );
    const mode = classifyIndexCheckHistory(
      history.rows.map((row) => row.migration_name),
      migrationEvidence().map((row) => row.name),
    );
    const sql = readFileSync(
      new URL(
        '../prisma/migrations/0004_financial_query_indexes/migration.sql',
        import.meta.url,
      ),
      'utf8',
    )
      .replace(/^BEGIN;\s*$/m, '')
      .replace(/^COMMIT;\s*$/m, '');
    assert.equal((sql.match(/CREATE INDEX/g) || []).length, 2);
    assert.ok(!/DROP|DELETE|UPDATE|ALTER/i.test(sql));
    if (mode === 'pre-index-rehearsal') {
      await client.query(sql);
      const indexes = await client.query(
        'SELECT indexname FROM pg_indexes WHERE schemaname=$1 AND indexname = ANY($2::text[])',
        ['public', FINANCIAL_QUERY_INDEXES],
      );
      assert.equal(indexes.rowCount, FINANCIAL_QUERY_INDEXES.length);
      await client.query('ROLLBACK');
      const after = await client.query(
        'SELECT indexname FROM pg_indexes WHERE schemaname=$1 AND indexname = ANY($2::text[])',
        ['public', FINANCIAL_QUERY_INDEXES],
      );
      assert.equal(after.rowCount, 0);
      console.log(
        'Two staging indexes passed transactional creation and rollback checks.',
      );
    } else {
      const indexes = await client.query(
        'SELECT indexname FROM pg_indexes WHERE schemaname=$1 AND indexname = ANY($2::text[])',
        ['public', CURRENT_STAGING_INDEXES],
      );
      assert.equal(indexes.rowCount, CURRENT_STAGING_INDEXES.length);
      await client.query('ROLLBACK');
      console.log(
        'All 11 staging migrations applied and required financial/operational/query indexes verified.',
      );
    }
  } catch {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Staging index verification failed; no credentials printed.');
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await run();
