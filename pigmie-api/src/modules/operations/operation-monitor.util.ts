export type IncidentCode =
  | 'API_UNREACHABLE'
  | 'API_NOT_READY'
  | 'AUTH_PROVIDER_UNAVAILABLE'
  | 'JOB_STATE_UNAVAILABLE'
  | 'JOB_NEVER_SUCCEEDED'
  | 'JOB_STALE'
  | 'JOB_FAILED'
  | 'JOB_STUCK'
  | 'OFFSITE_BACKUP_UNVERIFIED'
  | 'BACKUP_STALE';
export interface Condition {
  code: IncidentCode;
  component: string;
}
export interface JobHealth {
  job_name: 'overdue_installments' | 'provisioning_reconciliation';
  last_started: Date | string | null;
  last_succeeded: Date | string | null;
  last_failed: Date | string | null;
  running_since: Date | string | null;
}
const timestamp = (value: Date | string | null) =>
  value === null ? null : new Date(value).getTime();
export function assessJobs(
  rows: JobHealth[],
  now: number,
  maxRuntimeMs = 30 * 60_000,
): Condition[] {
  const result: Condition[] = [];
  for (const job of [
    'overdue_installments',
    'provisioning_reconciliation',
  ] as const) {
    const matches = rows.filter((row) => row.job_name === job);
    if (matches.length !== 1) {
      result.push({ code: 'JOB_STATE_UNAVAILABLE', component: job });
      continue;
    }
    const row = matches[0];
    const times = [
      row.last_started,
      row.last_succeeded,
      row.last_failed,
      row.running_since,
    ].map(timestamp);
    if (
      times.some(
        (value) => value !== null && (!Number.isFinite(value) || value > now),
      )
    ) {
      result.push({ code: 'JOB_STATE_UNAVAILABLE', component: job });
      continue;
    }
    const [, success, failure, running] = times;
    if (success === null)
      result.push({ code: 'JOB_NEVER_SUCCEEDED', component: job });
    else if (
      now - success >
      (job === 'overdue_installments' ? 30 * 60 * 60_000 : 45 * 60_000)
    )
      result.push({ code: 'JOB_STALE', component: job });
    if (failure !== null && (success === null || failure >= success))
      result.push({ code: 'JOB_FAILED', component: job });
    if (running !== null && now - running > maxRuntimeMs)
      result.push({ code: 'JOB_STUCK', component: job });
  }
  return result;
}
export function fixedOrigin(value: string, provider = false): string {
  try {
    const url = new URL(value);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      url.origin !== value ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !(
        url.protocol === 'https:' ||
        (!provider && loopback && url.protocol === 'http:')
      ) ||
      (provider && !/^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname))
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new Error('A fixed supported monitoring origin is required');
  }
}
export async function probeJson(
  url: string,
  kind: 'api' | 'jwks',
  transport: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await transport(url, {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
      headers: { Accept: 'application/json' },
    });
    if (
      !response.ok ||
      !response.headers.get('content-type')?.includes('application/json')
    )
      return false;
    // Refuse unbounded diagnostics or malicious responses; do not log any body.
    const reader = response.body?.getReader();
    if (!reader) return false;
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > 64 * 1024) {
        await reader.cancel();
        return false;
      }
      chunks.push(part.value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object') return false;
    if (kind === 'api') return 'status' in body && body.status === 'ok';
    return (
      'keys' in body &&
      Array.isArray(body.keys) &&
      body.keys.every(
        (key: unknown) =>
          !!key &&
          typeof key === 'object' &&
          'kid' in key &&
          typeof key.kid === 'string' &&
          'kty' in key &&
          ['RSA', 'EC', 'OKP'].includes(String(key.kty)) &&
          !('k' in key) &&
          !('d' in key),
      )
    );
  } catch {
    return false;
  }
}
export interface MonitorState {
  version: 1;
  active: Record<string, { firstSeen: string; lastSeen: string }>;
}
export function advanceIncidents(
  previous: MonitorState,
  conditions: Condition[],
  now: number,
) {
  const components = [
    'api',
    'database',
    'auth',
    'overdue_installments',
    'provisioning_reconciliation',
    'backup',
  ];
  const codes = [
    'API_UNREACHABLE',
    'API_NOT_READY',
    'AUTH_PROVIDER_UNAVAILABLE',
    'JOB_STATE_UNAVAILABLE',
    'JOB_NEVER_SUCCEEDED',
    'JOB_STALE',
    'JOB_FAILED',
    'JOB_STUCK',
    'OFFSITE_BACKUP_UNVERIFIED',
    'BACKUP_STALE',
  ];
  const validKey = (key: string) => {
    const parts = key.split(':');
    return (
      parts.length === 2 &&
      components.includes(parts[0]) &&
      codes.includes(parts[1])
    );
  };
  if (
    previous.version !== 1 ||
    !previous.active ||
    typeof previous.active !== 'object'
  )
    throw new Error('Invalid incident state');
  for (const [key, value] of Object.entries(previous.active)) {
    if (
      !validKey(key) ||
      !value ||
      !Number.isFinite(Date.parse(value.firstSeen)) ||
      !Number.isFinite(Date.parse(value.lastSeen)) ||
      Date.parse(value.lastSeen) < Date.parse(value.firstSeen)
    )
      throw new Error('Invalid incident state');
  }
  const at = new Date(now).toISOString();
  const next: MonitorState = { version: 1, active: {} };
  const opened: string[] = [];
  const recovered: string[] = [];
  for (const condition of conditions) {
    const key = condition.component + ':' + condition.code;
    if (!validKey(key)) throw new Error('Invalid incident classification');
    const prior = previous.active[key];
    next.active[key] = { firstSeen: prior?.firstSeen ?? at, lastSeen: at };
    if (!prior) opened.push(key);
  }
  for (const key of Object.keys(previous.active))
    if (!next.active[key]) recovered.push(key);
  return { state: next, opened: opened.sort(), recovered: recovered.sort() };
}
