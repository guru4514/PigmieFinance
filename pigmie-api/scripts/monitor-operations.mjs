// Independent one-shot operator monitor. Never import application credentials or send messages.
import { readFileSync, mkdirSync, realpathSync, existsSync } from 'node:fs';
import { resolve, sep, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parse } from 'dotenv';
import { monitorConnection, verifyMonitor } from './monitor-connection.mjs';
import { assessBackupEvidence } from './monitor-backup-evidence.mjs';
import { openMonitorState } from './monitor-state.mjs';
const require = createRequire(import.meta.url);
const workspace = realpathSync(
  fileURLToPath(new URL('../../', import.meta.url)),
);
let database, state;
try {
  const {
    fixedOrigin,
    probeJson,
    assessJobs,
    advanceIncidents,
  } = require('../dist/modules/operations/operation-monitor.util.js');
  if (process.argv.length !== 2)
    throw new Error('Unsupported monitor arguments');
  const file = fileURLToPath(new URL('../.env.operations', import.meta.url));
  const saved = existsSync(file) ? parse(readFileSync(file)) : {};
  const names = [
    'MONITOR_PROJECT_REF',
    'MONITOR_SUPABASE_URL',
    'MONITOR_API_ORIGIN',
    'MONITOR_DATABASE_URL',
    'MONITOR_OFFSITE_EVIDENCE',
  ];
  const config = Object.fromEntries(
    names.map((name) => [name, process.env[name] ?? saved[name]]),
  );
  if (!/^[a-z0-9]{20}$/.test(config.MONITOR_PROJECT_REF ?? ''))
    throw new Error('Monitor configuration required');
  const provider = fixedOrigin(config.MONITOR_SUPABASE_URL, true);
  if (
    new URL(provider).hostname !==
    config.MONITOR_PROJECT_REF + '.supabase.co'
  )
    throw new Error('Monitor target mismatch');
  const api = fixedOrigin(config.MONITOR_API_ORIGIN);
  const directory = resolve(workspace, '.recovery', 'operations-monitor');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const checked = realpathSync(directory);
  if (!checked.startsWith(workspace + sep) || checked !== directory)
    throw new Error('Unsafe monitor state directory');
  // Never remove another process's lock automatically. After process interruption,
  // the incident runbook requires paused runners and verified dead-owner review.
  state = openMonitorState(checked);
  const previous = state.read();
  const [live, ready, auth] = await Promise.all([
    probeJson(api + '/api/v1/health/live', 'api'),
    probeJson(api + '/api/v1/health', 'api'),
    probeJson(provider + '/auth/v1/.well-known/jwks.json', 'jwks'),
  ]);
  const conditions = [];
  if (!live) conditions.push({ component: 'api', code: 'API_UNREACHABLE' });
  else if (!ready) conditions.push({ component: 'api', code: 'API_NOT_READY' });
  if (!auth)
    conditions.push({ component: 'auth', code: 'AUTH_PROVIDER_UNAVAILABLE' });
  let jobs;
  try {
    database = monitorConnection(
      config.MONITOR_DATABASE_URL,
      config.MONITOR_PROJECT_REF,
    );
    await database.connect();
    await verifyMonitor(database);
    jobs = (await database.query('SELECT * FROM public.runtime_job_health()'))
      .rows;
  } catch {
    conditions.push({ component: 'database', code: 'JOB_STATE_UNAVAILABLE' });
  }
  if (jobs) conditions.push(...assessJobs(jobs, Date.now()));
  conditions.push(
    ...assessBackupEvidence(
      realpathSync(join(workspace, '.recovery')),
      config.MONITOR_OFFSITE_EVIDENCE,
      config.MONITOR_PROJECT_REF,
    ),
  );
  const now = Date.now();
  const transition = advanceIncidents(previous, conditions, now);
  const events = [
    ...transition.opened.map((key) => ({
      kind: 'opened',
      key,
      at: new Date(now).toISOString(),
    })),
    ...transition.recovered.map((key) => ({
      kind: 'recovered',
      key,
      at: new Date(now).toISOString(),
    })),
  ];
  const document = {
    ...transition.state,
    history: [...previous.history, ...events].slice(-1000),
  };
  state.write(document);
  console.log(
    JSON.stringify({
      checkedAt: new Date(now).toISOString(),
      conditions,
      opened: transition.opened,
      recovered: transition.recovered,
      statePersisted: true,
      notificationsSent: false,
    }),
  );
  if (conditions.length) process.exitCode = 1;
} catch {
  console.error(
    JSON.stringify({
      monitorExecutionFailed: true,
      stateNotClaimedHealthy: true,
      diagnosticsSuppressed: true,
    }),
  );
  process.exitCode = 2;
} finally {
  await database?.end().catch(() => {});
  try {
    state?.close();
  } catch {
    process.exitCode = 2;
  }
}
