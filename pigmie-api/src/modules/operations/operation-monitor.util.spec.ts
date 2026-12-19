import {
  assessJobs,
  advanceIncidents,
  fixedOrigin,
  probeJson,
  JobHealth,
} from './operation-monitor.util';
const now = Date.parse('2026-10-15T10:00:00Z');
const healthy = (): JobHealth[] =>
  ['overdue_installments', 'provisioning_reconciliation'].map((job_name) => ({
    job_name: job_name as JobHealth['job_name'],
    last_started: new Date(now - 1000),
    last_succeeded: new Date(now - 500),
    last_failed: null,
    running_since: null,
  }));
describe('Independent operational classification', () => {
  it('does not invent successful jobs after a restart with no evidence', () => {
    expect(assessJobs([], now)).toEqual([
      { code: 'JOB_STATE_UNAVAILABLE', component: 'overdue_installments' },
      {
        code: 'JOB_STATE_UNAVAILABLE',
        component: 'provisioning_reconciliation',
      },
    ]);
    const rows = healthy();
    rows[0].last_succeeded = null;
    expect(assessJobs(rows, now)).toContainEqual({
      code: 'JOB_NEVER_SUCCEEDED',
      component: 'overdue_installments',
    });
  });
  it('detects partial failures, stale success and abandoned runs independently', () => {
    const rows = healthy();
    rows[0].last_succeeded = new Date(now - 31 * 3600000);
    rows[0].last_failed = new Date(now - 1000);
    rows[0].running_since = new Date(now - 3600000);
    expect(assessJobs(rows, now)).toEqual([
      { code: 'JOB_STALE', component: 'overdue_installments' },
      { code: 'JOB_FAILED', component: 'overdue_installments' },
      { code: 'JOB_STUCK', component: 'overdue_installments' },
    ]);
    expect(assessJobs(healthy(), now)).toEqual([]);
  });
  it('fails closed for duplicate or impossible timestamp evidence', () => {
    const rows = healthy();
    rows[0].last_succeeded = 'invalid';
    expect(assessJobs(rows, now)[0].code).toBe('JOB_STATE_UNAVAILABLE');
    expect(assessJobs([...healthy(), healthy()[0]], now)[0].code).toBe(
      'JOB_STATE_UNAVAILABLE',
    );
  });
  it('opens one incident, keeps its original time, and records recovery only once', () => {
    const failure = { code: 'API_UNREACHABLE' as const, component: 'api' };
    const first = advanceIncidents({ version: 1, active: {} }, [failure], now);
    expect(first.opened).toEqual(['api:API_UNREACHABLE']);
    const repeated = advanceIncidents(first.state, [failure], now + 1000);
    expect(repeated.opened).toEqual([]);
    expect(repeated.state.active['api:API_UNREACHABLE'].firstSeen).toBe(
      new Date(now).toISOString(),
    );
    const recovered = advanceIncidents(repeated.state, [], now + 2000);
    expect(recovered.recovered).toEqual(['api:API_UNREACHABLE']);
    expect(advanceIncidents(recovered.state, [], now + 3000).recovered).toEqual(
      [],
    );
  });
  it.each([
    'https://user:private@example.test',
    'http://external.test',
    'https://example.test/path',
    'https://example.test?secret=value',
    'https://example.test#token',
  ])('rejects unsafe configured origin', (value) =>
    expect(() => fixedOrigin(value)).toThrow('fixed supported'),
  );
  it('accepts fixed loopback app and provider origins, never arbitrary provider hosts', () => {
    expect(fixedOrigin('http://localhost:3001')).toBe('http://localhost:3001');
    expect(() => fixedOrigin('https://external.test', true)).toThrow();
    expect(fixedOrigin('https://abcdefghijklmnopqrst.supabase.co', true)).toBe(
      'https://abcdefghijklmnopqrst.supabase.co',
    );
  });
  it('does not expose or replay malformed persisted incident keys', () => {
    expect(() =>
      advanceIncidents(
        {
          version: 1,
          active: {
            'private diagnostic': { firstSeen: 'invalid', lastSeen: 'invalid' },
          },
        },
        [],
        now,
      ),
    ).toThrow('Invalid incident state');
  });
  it.each([503, 401, 429])(
    'treats HTTP %s as unavailable without reading diagnostics',
    async (status) => {
      const transport = jest
        .fn()
        .mockResolvedValue(
          new Response('Synthetic secret provider diagnostic', { status }),
        );
      expect(
        await probeJson(
          'http://localhost/health',
          'api',
          transport as typeof fetch,
        ),
      ).toBe(false);
    },
  );
  it('requires a bounded valid JSON status rather than any successful response', async () => {
    const transport = jest
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok' }), {
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('<html>proxy</html>', {
          headers: { 'content-type': 'text/html' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('x'.repeat(65537), {
          headers: { 'content-type': 'application/json' },
        }),
      );
    expect(
      await probeJson(
        'http://localhost/health',
        'api',
        transport as typeof fetch,
      ),
    ).toBe(true);
    expect(
      await probeJson(
        'http://localhost/health',
        'api',
        transport as typeof fetch,
      ),
    ).toBe(false);
    expect(
      await probeJson(
        'http://localhost/health',
        'api',
        transport as typeof fetch,
      ),
    ).toBe(false);
  });
  it('checks provider endpoint availability without claiming sign-in or requiring asymmetric keys', async () => {
    const transport = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ keys: [] }), {
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(
      await probeJson(
        'https://provider.invalid/jwks',
        'jwks',
        transport as typeof fetch,
      ),
    ).toBe(true);
  });
});
