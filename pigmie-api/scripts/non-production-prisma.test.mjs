import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
require('ts-node').register({
  project: fileURLToPath(new URL('../tsconfig.json', import.meta.url)),
});

const {
  assertNonProductionDatabaseEnv,
  buildVerifiedTlsPoolConfig,
} = require('./non-production-prisma.ts');

const sampleUrl =
  'postgresql://postgres:dummy-password@db.abcdefghijklmnopqrst.supabase.co:5432/postgres?sslmode=disable&sslaccept=accept_invalid_certs&sslrootcert=/tmp/fake.crt';

test('non-production database guard rejects production environments and missing URLs', () => {
  assert.throws(
    () =>
      assertNonProductionDatabaseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: sampleUrl,
      }),
    /production environment/,
  );
  assert.throws(
    () =>
      assertNonProductionDatabaseEnv({
        NODE_ENV: 'development',
        APP_ENV: 'production',
        DATABASE_URL: sampleUrl,
      }),
    /production environment/,
  );
  assert.throws(
    () =>
      assertNonProductionDatabaseEnv(
        {
          NODE_ENV: 'development',
          APP_ENV: 'staging',
          DATABASE_URL: sampleUrl,
        },
        { allowStaging: false },
      ),
    /staging/,
  );
  assert.throws(
    () => assertNonProductionDatabaseEnv({ NODE_ENV: 'development' }),
    /DATABASE_URL/,
  );
  assert.equal(
    assertNonProductionDatabaseEnv({
      NODE_ENV: 'development',
      DATABASE_URL: sampleUrl,
    }),
    sampleUrl,
  );
});

test('buildVerifiedTlsPoolConfig pins supabase-ca.crt and strips weak TLS URL params', () => {
  const config = buildVerifiedTlsPoolConfig(sampleUrl);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.match(config.ssl.ca, /BEGIN CERTIFICATE/);
  const parsed = new URL(config.connectionString);
  for (const key of [
    'sslmode',
    'sslaccept',
    'sslcert',
    'sslrootcert',
    'sslkey',
  ]) {
    assert.equal(parsed.searchParams.has(key), false);
  }
});

test('buildVerifiedTlsPoolConfig fails closed when CA file is missing or URL is invalid', () => {
  assert.throws(
    () =>
      buildVerifiedTlsPoolConfig(
        sampleUrl,
        fileURLToPath(new URL('../prisma/missing-ca.crt', import.meta.url)),
      ),
    /supabase-ca\.crt/,
  );
  assert.throws(
    () => buildVerifiedTlsPoolConfig('not-a-valid-url'),
    /valid PostgreSQL/,
  );
  assert.throws(
    () => buildVerifiedTlsPoolConfig('https://example.com/postgres'),
    /valid PostgreSQL/,
  );
});
