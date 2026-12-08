import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, posix, win32 } from 'node:path';

export const WINDOWS_CHROMIUM_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

export const MACOS_CHROMIUM_PATHS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

export const LINUX_CHROMIUM_PATHS = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];

export const POSIX_CHROMIUM_COMMANDS = [
  'google-chrome',
  'google-chrome-stable',
  'chromium',
  'chromium-browser',
  'microsoft-edge',
];

export const WINDOWS_CHROMIUM_COMMANDS = ['chrome.exe', 'msedge.exe'];

function defaultLookupCommand(command, platform) {
  if (platform === 'win32') return undefined;
  try {
    const resolved = execFileSync('which', [command], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .split(/\r?\n/)[0];
    return resolved || undefined;
  } catch {
    return undefined;
  }
}

function searchPathEntries(command, env, pathDelimiter, pathJoin, exists) {
  const pathValue = env.PATH ?? env.Path ?? '';
  for (const directory of pathValue.split(pathDelimiter)) {
    const trimmed = directory.trim();
    if (!trimmed) continue;
    const candidate = pathJoin(trimmed, command);
    if (exists(candidate)) return candidate;
  }
  return undefined;
}

export function findChromiumExecutable(options = {}) {
  const {
    env = process.env,
    platform = process.platform,
    exists = existsSync,
    lookupCommand = defaultLookupCommand,
    pathDelimiter = platform === 'win32' ? ';' : delimiter === ';' && options.platform ? ':' : delimiter,
  } = options;
  const pathJoin = platform === 'win32' ? win32.join : posix.join;

  const override = env.PIGMIE_TEST_BROWSER?.trim();
  if (override) {
    if (exists(override)) return override;
    if (!override.includes('/') && !override.includes('\\')) {
      const fromPath = searchPathEntries(
        override,
        env,
        pathDelimiter,
        pathJoin,
        exists,
      );
      if (fromPath) return fromPath;
      const resolved = lookupCommand(override, platform);
      if (resolved && exists(resolved)) return resolved;
    }
  }

  const platformPaths =
    platform === 'win32'
      ? [
          ...WINDOWS_CHROMIUM_PATHS,
          ...(env.LOCALAPPDATA
            ? [pathJoin(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe')]
            : []),
        ]
      : platform === 'darwin'
        ? [...MACOS_CHROMIUM_PATHS, ...LINUX_CHROMIUM_PATHS]
        : LINUX_CHROMIUM_PATHS;

  for (const candidate of platformPaths) {
    if (exists(candidate)) return candidate;
  }

  const commands =
    platform === 'win32' ? WINDOWS_CHROMIUM_COMMANDS : POSIX_CHROMIUM_COMMANDS;
  for (const command of commands) {
    const fromPath = searchPathEntries(
      command,
      env,
      pathDelimiter,
      pathJoin,
      exists,
    );
    if (fromPath) return fromPath;
    const resolved = lookupCommand(command, platform);
    if (resolved && exists(resolved)) return resolved;
  }

  return undefined;
}

export function chromiumLaunchArgs(
  profile,
  { platform = process.platform, env = process.env } = {},
) {
  return [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    ...(platform === 'linux' && env.CI === 'true' ? ['--no-sandbox'] : []),
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank',
  ];
}
