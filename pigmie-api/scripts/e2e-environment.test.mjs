import test from 'node:test';
import assert from 'node:assert/strict';
import { e2eEnvironment } from './e2e-environment.mjs';

test('end-to-end child never inherits operator credentials, dotenv files or Node hooks', () => {
  const parent = Object.fromEntries(
    [
      'RUNTIME_DATABASE_URL',
      'DATABASE_URL',
      'DIRECT_URL',
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'PII_ENCRYPTION_KEY',
      'BACKUP_ENCRYPTION_KEY',
      'R2_ACCESS_KEY_ID',
      'SMTP_HOST',
      'SMTP_PASS',
      'VAPID_PRIVATE_KEY',
      'NODE_OPTIONS',
      'NODE_EXTRA_CA_CERTS',
      'NODE_TLS_REJECT_UNAUTHORIZED',
      'DOTENV_CONFIG_PATH',
      'APP_ENV',
      'NODE_ENV',
    ].map((name) => [name, 'operator-value-must-not-be-inherited']),
  );
  const result = e2eEnvironment({
    ...parent,
    PATH: 'synthetic-path',
    SystemRoot: 'synthetic-system',
  });
  assert.equal(result.PATH, 'synthetic-path');
  assert.equal(result.SystemRoot, 'synthetic-system');
  assert.equal(result.APP_ENV, 'staging');
  assert.equal(result.NODE_ENV, 'test');
  assert.match(result.DOTENV_CONFIG_PATH, /never-load-operator-environment$/);
  assert.equal(JSON.stringify(result).includes('operator-value'), false);
});
