import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import {
  probeEnvironment,
  verifyPackageEntries,
} from './verify-runtime-package.mjs';

const required = [
  'dist/main.js',
  'dist/app.module.js',
  'dist/prisma/runtime-database.util.js',
  'prisma/supabase-ca.crt',
  'prisma/schema.prisma',
  'package.json',
];
test('accepts the minimal compiled package', () =>
  verifyPackageEntries(required));
for (const file of [
  '.env',
  'prisma/migrations/0001/migration.sql',
  'dist/main.js.map',
  'dist/main.spec.js',
  '../outside.js',
  'dist/../../outside.js',
]) {
  test(`rejects unsafe or unnecessary package asset: ${file}`, () => {
    assert.throws(() => verifyPackageEntries([...required, file]));
  });
}
for (const file of required) {
  test(`rejects missing runtime asset: ${file}`, () => {
    assert.throws(() =>
      verifyPackageEntries(required.filter((entry) => entry !== file)),
    );
  });
}

test('isolated probe excludes operator secrets, runtime secrets and Node hooks', () => {
  const inherited = Object.fromEntries(
    [
      'DATABASE_URL',
      'DIRECT_URL',
      'RUNTIME_DATABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'PII_ENCRYPTION_KEY',
      'BACKUP_ENCRYPTION_KEY',
      'NODE_OPTIONS',
      'NODE_PATH',
      'DOTENV_CONFIG_PATH',
      'CORS_ORIGIN',
      'APP_ENV',
    ].map((name) => [name, 'inherited-sensitive-value']),
  );
  const environment = probeEnvironment({
    ...inherited,
    PATH: 'permitted-executable-path',
  });
  assert.equal(environment.PATH, 'permitted-executable-path');
  assert.equal(environment.NODE_ENV, 'production');
  assert.ok(!Object.values(environment).includes('inherited-sensitive-value'));
  for (const name of [
    'DATABASE_URL',
    'DIRECT_URL',
    'NODE_OPTIONS',
    'DOTENV_CONFIG_PATH',
    'BACKUP_ENCRYPTION_KEY',
    'APP_ENV',
  ])
    assert.equal(environment[name], undefined);
});

test('the runtime probe resolves the selected clean dependency installation', () => {
  const environment = probeEnvironment(
    { NODE_PATH: 'untrusted-fallback' },
    'isolated-installation',
  );
  assert.equal(
    environment.NODE_PATH,
    join('isolated-installation', 'node_modules'),
  );
});
