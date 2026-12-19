import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  probeEnvironment,
  verifyRuntimePackage,
} from './verify-runtime-package.mjs';

const api = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let phase = 'runtime validation';
let root;
const digest = (path) =>
  createHash('sha256').update(readFileSync(path)).digest('hex');

try {
  assert.equal(process.versions.node.split('.')[0], '22', 'Run with Node 22');
  const npm =
    process.env.npm_execpath ??
    join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  const originalLock = digest(join(api, 'package-lock.json'));
  root = mkdtempSync(join(tmpdir(), 'pigmie-production-install-'));
  mkdirSync(join(root, 'prisma'));
  for (const file of [
    'package.json',
    'package-lock.json',
    'prisma/schema.prisma',
  ]) {
    copyFileSync(join(api, file), join(root, file));
  }
  const environment = probeEnvironment(process.env, root);
  delete environment.NODE_PATH;
  environment.PATH = [
    dirname(process.execPath),
    environment.PATH ?? environment.Path ?? '',
  ].join(process.platform === 'win32' ? ';' : ':');
  // Never consult user/global npm credentials or inherit npm execution overrides.
  environment.npm_config_userconfig = join(root, 'unused-user-npmrc');
  environment.npm_config_globalconfig = join(root, 'unused-global-npmrc');
  environment.npm_config_cache = join(root, 'npm-cache');
  environment.npm_config_registry = 'https://registry.npmjs.org';
  const command = (args, timeout = 300000, cwd = root) =>
    execFileSync(process.execPath, args, {
      cwd,
      env: environment,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    });
  phase = 'clean production dependency installation';
  console.log('Starting isolated production-only dependency installation.');
  command([
    npm,
    'ci',
    '--omit=dev',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
  ]);
  assert.equal(digest(join(root, 'package-lock.json')), originalLock);
  const npmVersion = command([npm, '--version'], 30000).trim();
  phase = 'production dependency inventory';
  const inventory = JSON.parse(
    command([npm, 'ls', '--omit=dev', '--all', '--json'], 60000),
  );
  const installed = new Set();
  const visit = (entry) => {
    for (const [name, dependency] of Object.entries(entry.dependencies ?? {})) {
      installed.add(`${name}@${dependency.version}`);
      visit(dependency);
    }
  };
  visit(inventory);
  for (const name of ['jest', 'ts-jest', '@nestjs/cli', 'eslint']) {
    phase = `production dependency inventory (${name})`;
    assert.ok(
      ![...installed].some((item) => item.startsWith(`${name}@`)),
      'Development tooling retained',
    );
  }
  phase = 'fresh Prisma client generation';
  command(
    [
      join(root, 'node_modules/prisma/build/index.js'),
      'generate',
      '--schema',
      'prisma/schema.prisma',
    ],
    120000,
  );
  phase = 'isolated compiled runtime probe';
  // npm pack must also run under Node 22, using the explicitly selected npm CLI.
  process.env.npm_execpath = npm;
  await verifyRuntimePackage(root);
  phase = 'production advisory assessment';
  const assess = (flags, cwd = root) => {
    let auditText;
    try {
      auditText = command([npm, 'audit', ...flags, '--json'], 120000, cwd);
    } catch (error) {
      assert.equal(error.status, 1, 'Audit unavailable');
      auditText = error.stdout;
    }
    const audit = JSON.parse(auditText);
    assert.ok(audit.metadata && !audit.error, 'Audit unavailable');
    const advisories = new Map();
    for (const entry of Object.values(audit.vulnerabilities ?? {})) {
      for (const via of entry.via ?? []) {
        if (typeof via === 'object') {
          assert.ok(
            /^https:\/\/github.com\/advisories\/GHSA-[a-z0-9-]+$/.test(via.url),
          );
          advisories.set(via.url, {
            package: via.name,
            severity: via.severity,
            url: via.url,
            range: via.range,
          });
        }
      }
    }
    return {
      vulnerabilityCounts: audit.metadata.vulnerabilities,
      advisories: [...advisories.values()],
    };
  };
  const productionAudit = assess(['--omit=dev']);
  phase = 'complete API lockfile advisory assessment';
  const apiLockfileAudit = assess(['--include=dev', '--package-lock-only']);
  phase = 'complete web lockfile advisory assessment';
  const webRoot = join(root, 'web-audit');
  mkdirSync(webRoot);
  for (const file of ['package.json', 'package-lock.json'])
    copyFileSync(join(api, '../pigmie-web', file), join(webRoot, file));
  const webLockfileAudit = assess(
    ['--include=dev', '--package-lock-only'],
    webRoot,
  );
  assert.equal(digest(join(api, 'package-lock.json')), originalLock);
  console.log(
    JSON.stringify({
      node: process.version,
      npm: npmVersion,
      lockfileSha256: originalLock,
      productionPackageVersions: installed.size,
      jestNestCliAndEslintAbsent: true,
      retainedPrismaPeerPackages: [...installed].filter((item) =>
        /^(?:prisma|@prisma\/config|typescript|mysql2|deepmerge-ts)@/.test(
          item,
        ),
      ),
      freshGeneratedClient: true,
      runtimeProbe: 'passed',
      productionAudit,
      apiLockfileAudit,
      webLockfileAudit,
    }),
  );
} catch {
  console.error(
    `Production rehearsal failed at ${phase}. Raw diagnostics and configuration suppressed.`,
  );
  process.exitCode = 1;
} finally {
  if (root) {
    try {
      assert.equal(dirname(resolve(root)), resolve(tmpdir()));
      assert.ok(root.startsWith(join(tmpdir(), 'pigmie-production-install-')));
      rmSync(root, { recursive: true, force: true });
    } catch {
      console.error(
        'Production rehearsal temporary-directory cleanup failed; diagnostics suppressed.',
      );
      process.exitCode = 1;
    }
  }
}
