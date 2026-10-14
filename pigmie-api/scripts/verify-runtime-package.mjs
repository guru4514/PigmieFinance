import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  credentialFileCategories,
  secretCategories,
} from '../../scripts/check-secrets.mjs';

const script = fileURLToPath(import.meta.url);
const api = resolve(dirname(script), '..');
let phase = 'package creation';

export function probeEnvironment(source, dependenciesRoot = api) {
  const environment = {};
  for (const name of [
    'PATH',
    'Path',
    'SystemRoot',
    'SYSTEMROOT',
    'TEMP',
    'TMP',
  ]) {
    if (source[name]) environment[name] = source[name];
  }
  return {
    ...environment,
    NODE_ENV: 'production',
    NODE_PATH: join(dependenciesRoot, 'node_modules'),
    SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
    RUNTIME_DATABASE_URL:
      'postgresql://pigmie_runtime:dummy-password@db.abcdefghijklmnopqrst.supabase.co/postgres',
    SUPABASE_SERVICE_ROLE_KEY: 'dummy-runtime-package-key',
    PII_ENCRYPTION_KEY: '0'.repeat(64),
    CORS_ORIGIN: 'https://runtime-package.example',
  };
}

export function verifyPackageEntries(entries) {
  for (const entry of entries) {
    assert.ok(
      /^(?:dist\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.js|prisma\/(?:supabase-ca\.crt|schema\.prisma)|package\.json|README\.md|LICENSE)$/.test(
        entry,
      ),
      'Unexpected runtime package file',
    );
    assert.equal(credentialFileCategories(entry).length, 0);
    assert.ok(!entry.endsWith('.spec.js'), 'Tests are not runtime assets');
  }
  for (const required of [
    'dist/main.js',
    'dist/app.module.js',
    'dist/prisma/runtime-database.util.js',
    'prisma/supabase-ca.crt',
    'prisma/schema.prisma',
    'package.json',
  ])
    assert.ok(
      entries.includes(required),
      'Required runtime package file missing',
    );
}

function javascriptFiles(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    return entry.isDirectory()
      ? javascriptFiles(path)
      : path.endsWith('.js')
        ? [path]
        : [];
  });
}

async function probe(root) {
  phase = 'compiled module imports';
  const require = createRequire(join(root, 'package.json'));
  // Import the compiled module graph without bootstrapping a server or opening a database.
  for (const file of javascriptFiles(join(root, 'dist'))) {
    if (file !== join(root, 'dist/main.js')) require(file);
  }
  const { runtimeDatabaseConfiguration } = require(
    join(root, 'dist/prisma/runtime-database.util.js'),
  );
  const config = runtimeDatabaseConfiguration(process.env);
  phase = 'TLS certificate';
  assert.equal(config.ssl.rejectUnauthorized, true);
  new X509Certificate(config.ssl.ca);
  const { PrismaService } = require(
    join(root, 'dist/prisma/prisma.service.js'),
  );
  phase = 'generated Prisma client';
  const client = new PrismaService();
  assert.equal(typeof client.loan.findMany, 'function');
  await client.onModuleDestroy();
  // Missing CA must fail closed even when every environment setting is present.
  rmSync(join(root, 'prisma/supabase-ca.crt'));
  phase = 'missing certificate denial';
  assert.throws(
    () => runtimeDatabaseConfiguration(process.env),
    /dedicated verified runtime/,
  );
}

export async function verifyRuntimePackage(dependenciesRoot = api) {
  const temporary = mkdtempSync(join(tmpdir(), 'pigmie-runtime-package-'));
  try {
    assert.ok(
      process.env.npm_execpath,
      'Run through the npm verification command',
    );
    const output = execFileSync(
      process.execPath,
      [
        process.env.npm_execpath,
        'pack',
        '--json',
        '--ignore-scripts',
        '--pack-destination',
        temporary,
      ],
      {
        cwd: api,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 60000,
      },
    );
    const [packed] = JSON.parse(output);
    phase = 'package file allowlist';
    verifyPackageEntries(packed.files.map((file) => file.path));
    assert.equal(packed.filename, 'pigmie-api-0.0.1.tgz');
    phase = 'package extraction';
    execFileSync(
      'tar',
      ['-xzf', join(temporary, packed.filename), '-C', temporary],
      { stdio: 'pipe', timeout: 30000, windowsHide: true },
    );
    const root = join(temporary, 'package');
    phase = 'package credential scan';
    for (const file of packed.files) {
      assert.equal(
        secretCategories(readFileSync(join(root, file.path), 'utf8')).length,
        0,
        'Credential content in runtime package',
      );
    }
    // The artifact is isolated from repository assets. Dependencies come from the
    // installation being verified; CI supplies a fresh production installation.
    phase = 'isolated runtime probe';
    const environment = probeEnvironment(process.env, dependenciesRoot);
    try {
      execFileSync(process.execPath, [script, '--probe', root], {
        cwd: root,
        env: environment,
        stdio: 'pipe',
        timeout: 30000,
        windowsHide: true,
      });
    } catch (error) {
      const diagnostic = String(error.stderr ?? '').match(
        /Runtime package verification failed at [a-zA-Z ]+\./,
      );
      if (diagnostic) console.error(diagnostic[0]);
      throw new Error('Isolated runtime probe failed');
    }
    console.log(
      'Runtime package verified: isolated compiled imports, generated client, verified TLS CA, no credential assets.',
    );
  } finally {
    assert.equal(dirname(resolve(temporary)), resolve(tmpdir()));
    assert.ok(temporary.startsWith(join(tmpdir(), 'pigmie-runtime-package-')));
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === script) {
  try {
    if (process.argv[2] === '--probe') await probe(resolve(process.argv[3]));
    else await verifyRuntimePackage();
  } catch (error) {
    console.error(
      `Failure type: ${/^[A-Z_]+$/.test(error.code ?? '') ? error.code : 'CHECK_FAILED'}`,
    );
    console.error(
      `Runtime package verification failed at ${phase}. Raw diagnostics and configuration suppressed.`,
    );
    process.exitCode = 1;
  }
}
