import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
export function monitorConnection(value, ref) {
  try {
    const url = new URL(value);
    assert.ok(
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
        url.password &&
        url.pathname === '/postgres',
    );
    assert.ok(
      (url.hostname === `db.${ref}.supabase.co` &&
        decodeURIComponent(url.username) === 'pigmie_monitor') ||
        (url.hostname.endsWith('.pooler.supabase.com') &&
          decodeURIComponent(url.username) === `pigmie_monitor.${ref}` &&
          url.port === '5432'),
    );
    for (const key of [
      'sslmode',
      'sslaccept',
      'sslcert',
      'sslrootcert',
      'sslkey',
    ])
      url.searchParams.delete(key);
    assert.equal([...url.searchParams].length, 0);
    return new pg.Client({
      connectionString: url.toString(),
      connectionTimeoutMillis: 5000,
      query_timeout: 5000,
      statement_timeout: 2000,
      ssl: {
        rejectUnauthorized: true,
        ca: readFileSync(
          new URL('../prisma/supabase-ca.crt', import.meta.url),
          'utf8',
        ),
      },
    });
  } catch {
    throw new Error('A dedicated verified monitor connection is required');
  }
}
export async function verifyMonitor(client) {
  const rows = (
    await client.query(
      `SELECT current_user::text AS role,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolinherit,EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS member,EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','auth','storage') AND c.relowner=r.oid) AS owner FROM pg_roles r WHERE rolname=current_user`,
    )
  ).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].role, 'pigmie_monitor');
  for (const key of [
    'rolsuper',
    'rolbypassrls',
    'rolcreaterole',
    'rolcreatedb',
    'rolinherit',
    'member',
    'owner',
  ])
    assert.equal(rows[0][key], false);
  const checks = (
    await client.query(
      `SELECT has_function_privilege(current_user,'public.runtime_job_health()','EXECUTE') AS health,has_function_privilege(current_user,'public.runtime_job_started(uuid,text)','EXECUTE') AS start,has_table_privilege(current_user,'public.staff','SELECT') AS staff,has_table_privilege(current_user,'public.operation_job_runs','SELECT') AS evidence`,
    )
  ).rows[0];
  assert.deepEqual(checks, {
    health: true,
    start: false,
    staff: false,
    evidence: false,
  });
}
