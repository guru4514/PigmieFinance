import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
async function dataProof(client, tables) {
  const result = [];
  for (const { schemaname, tablename } of tables)
    result.push(
      (
        await client.query(
          `SELECT count(*)::text AS count,md5(coalesce(string_agg(hash,'' ORDER BY hash),'')) AS digest FROM (SELECT md5(to_jsonb(t)::text) AS hash FROM ${quote(schemaname)}.${quote(tablename)} t) proof`,
        )
      ).rows[0],
    );
  return result;
}
async function denied(client, sql, code = '42501') {
  let rejected = false;
  try {
    await client.query(sql);
  } catch (error) {
    assert.equal(error.code, code);
    rejected = true;
  }
  assert.ok(rejected);
}
export async function rehearseOperationsMigration(client) {
  const tables = (
    await client.query(
      'SELECT schemaname,tablename FROM pg_tables WHERE schemaname=ANY($1) ORDER BY schemaname,tablename',
      [['public', 'auth', 'storage', 'pigmie_migration_evidence']],
    )
  ).rows;
  const before = await dataProof(client, tables);
  // pg_restore intentionally skips ownership/ACLs. Re-create only the prerequisite
  // schema visibility used by the already-verified runtime/standard browser roles.
  await client.query(
    'GRANT USAGE ON SCHEMA public TO pigmie_runtime, anon, authenticated',
  );
  await client.query(
    readFileSync(
      new URL(
        '../prisma/migrations/0010_operational_job_evidence/migration.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  const run = '00000000-0000-4000-8000-000000000017';
  await client.query('SET ROLE pigmie_runtime');
  await denied(client, 'SELECT * FROM public.operation_job_runs');
  await client.query(
    "SELECT public.runtime_job_started($1::uuid,'verification')",
    [run],
  );
  await denied(
    client,
    `SELECT public.runtime_job_finished('${run}'::uuid,'verification','succeeded',1,1)`,
    '23514',
  );
  await client.query(
    "SELECT public.runtime_job_finished($1::uuid,'verification','succeeded',1,0)",
    [run],
  );
  await denied(
    client,
    `SELECT public.runtime_job_finished('${run}'::uuid,'verification','succeeded',1,0)`,
    '22023',
  );
  await client.query('RESET ROLE');
  await client.query('SET ROLE pigmie_monitor');
  const health = (
    await client.query('SELECT * FROM public.runtime_job_health()')
  ).rows;
  assert.equal(health.length, 2);
  assert.ok(health.every((row) => row.last_succeeded === null));
  await denied(client, 'SELECT * FROM public.staff');
  await denied(client, 'SELECT * FROM public.operation_job_runs');
  await denied(
    client,
    `SELECT public.runtime_job_started('00000000-0000-4000-8000-000000000018'::uuid,'verification')`,
  );
  await client.query('RESET ROLE');
  await client.query('SET ROLE anon');
  await denied(client, 'SELECT * FROM public.runtime_job_health()');
  await client.query('RESET ROLE');
  await client.query('SET ROLE authenticated');
  await denied(client, 'SELECT * FROM public.runtime_job_health()');
  await client.query('RESET ROLE');
  assert.deepEqual(await dataProof(client, tables), before);
  assert.equal(
    (
      await client.query(
        'SELECT count(*)::int AS count FROM public.operation_job_runs',
      )
    ).rows[0].count,
    1,
  );
  return {
    operationMigrationRehearsed: true,
    originalRowsUnchanged: true,
    monitorReadOnlyVerified: true,
    browserDeniedVerified: true,
    duplicateCompletionDenied: true,
    partialSuccessRejected: true,
    fixtureNotReportedAsJobSuccess: true,
  };
}
