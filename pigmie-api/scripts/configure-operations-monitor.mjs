import assert from 'node:assert/strict';
import { writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { configuration, connection } from './deploy-runtime-isolation.mjs';
import { monitorConnection, verifyMonitor } from './monitor-connection.mjs';
const target = fileURLToPath(new URL('../.env.operations', import.meta.url));
let operator,
  monitor,
  written = false,
  committed = false;
try {
  assert.equal(process.argv[2], '--staging');
  assert.equal(process.argv.length, 3);
  const { config, ref } = configuration('--staging');
  assert.ok(!existsSync(target));
  assert.equal(
    spawnSync('git', ['check-ignore', '--quiet', '--', target], {
      stdio: 'ignore',
      windowsHide: true,
    }).status,
    0,
  );
  operator = connection(config.DIRECT_URL, ref);
  await operator.connect();
  const role = (
    await operator.query(
      "SELECT rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolinherit FROM pg_roles WHERE rolname='pigmie_monitor'",
    )
  ).rows;
  assert.deepEqual(role, [
    {
      rolcanlogin: false,
      rolsuper: false,
      rolbypassrls: false,
      rolcreaterole: false,
      rolcreatedb: false,
      rolinherit: false,
    },
  ]);
  const password = randomBytes(32).toString('hex');
  const url = new URL(config.DIRECT_URL);
  url.username = url.hostname.endsWith('.pooler.supabase.com')
    ? `pigmie_monitor.${ref}`
    : 'pigmie_monitor';
  url.password = password;
  await operator.query('BEGIN');
  // Generated hexadecimal only. Never emit the password-bearing statement or configuration.
  await operator.query(
    `ALTER ROLE pigmie_monitor LOGIN PASSWORD '${password}'`,
  );
  writeFileSync(
    target,
    `MONITOR_PROJECT_REF=${ref}\nMONITOR_SUPABASE_URL=${config.SUPABASE_URL}\nMONITOR_API_ORIGIN=http://localhost:3001\nMONITOR_DATABASE_URL="${url.toString()}"\n`,
    { flag: 'wx', mode: 0o600 },
  );
  written = true;
  if (process.platform === 'win32')
    execFileSync(
      'icacls.exe',
      [
        target,
        '/inheritance:r',
        '/grant:r',
        `${process.env.USERDOMAIN}\\${process.env.USERNAME}:F`,
      ],
      { stdio: 'ignore', windowsHide: true },
    );
  await operator.query('COMMIT');
  committed = true;
  monitor = monitorConnection(url.toString(), ref);
  await monitor.connect();
  await verifyMonitor(monitor);
  console.log(
    JSON.stringify({
      monitorConfigured: true,
      actualLeastPrivilegeLoginVerified: true,
      apiCredentialsUnchanged: true,
      secretOutput: false,
    }),
  );
} catch {
  await operator?.query('ROLLBACK').catch(() => {});
  if (written && !committed) unlinkSync(target);
  console.error(
    JSON.stringify({
      monitorConfigurationFailed: true,
      roleAndFileCommitted: committed,
      credentialsSuppressed: true,
    }),
  );
  process.exitCode = 1;
} finally {
  await monitor?.end().catch(() => {});
  await operator?.end().catch(() => {});
}
