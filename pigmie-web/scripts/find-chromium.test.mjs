import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chromiumLaunchArgs,
  findChromiumExecutable,
} from './find-chromium.mjs';

test('prefers PIGMIE_TEST_BROWSER when configured and present', () => {
  const custom = '/opt/custom/chromium';
  const result = findChromiumExecutable({
    env: { PIGMIE_TEST_BROWSER: custom, PATH: '' },
    platform: 'linux',
    exists: (path) =>
      path === custom || path === '/usr/bin/google-chrome',
    lookupCommand: () => undefined,
  });
  assert.equal(result, custom);
});

test('discovers Windows Chrome and Edge paths without breaking Windows defaults', () => {
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  assert.equal(
    findChromiumExecutable({
      env: {},
      platform: 'win32',
      exists: (path) => path === edge,
      lookupCommand: () => undefined,
    }),
    edge,
  );
});

test('discovers standard Linux paths and falls back to PATH / which lookup on Linux and macOS', () => {
  assert.equal(
    findChromiumExecutable({
      env: {},
      platform: 'linux',
      exists: (path) => path === '/usr/bin/chromium',
      lookupCommand: () => undefined,
    }),
    '/usr/bin/chromium',
  );

  const macBinary =
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  assert.equal(
    findChromiumExecutable({
      env: {},
      platform: 'darwin',
      exists: (path) => path === macBinary,
      lookupCommand: () => undefined,
    }),
    macBinary,
  );

  const nixChromium = '/nix/store/chromium-bin/bin/chromium';
  assert.equal(
    findChromiumExecutable({
      env: { PATH: '/nix/store/chromium-bin/bin:/usr/local/bin' },
      platform: 'linux',
      pathDelimiter: ':',
      exists: (path) =>
        path === '/nix/store/chromium-bin/bin/chromium' ||
        path === nixChromium,
      lookupCommand: () => undefined,
    }),
    nixChromium,
  );

  assert.equal(
    findChromiumExecutable({
      env: { PATH: '' },
      platform: 'linux',
      pathDelimiter: ':',
      exists: (path) => path === '/opt/bin/google-chrome',
      lookupCommand: (command) =>
        command === 'google-chrome' ? '/opt/bin/google-chrome' : undefined,
    }),
    '/opt/bin/google-chrome',
  );
});

test('returns undefined when no browser executable exists and adds --no-sandbox only on Linux CI', () => {
  assert.equal(
    findChromiumExecutable({
      env: { PATH: '' },
      platform: 'linux',
      exists: () => false,
      lookupCommand: () => undefined,
    }),
    undefined,
  );

  assert.equal(
    chromiumLaunchArgs('/tmp/profile', {
      platform: 'win32',
      env: { CI: 'true' },
    }).includes('--no-sandbox'),
    false,
  );
  assert.equal(
    chromiumLaunchArgs('/tmp/profile', {
      platform: 'linux',
      env: { CI: 'true' },
    }).includes('--no-sandbox'),
    true,
  );
});
