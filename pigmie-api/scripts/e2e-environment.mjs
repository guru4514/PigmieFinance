import { fileURLToPath } from 'node:url';

export function e2eEnvironment(parent = process.env) {
  return {
    ...Object.fromEntries(
      ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']
        .filter((name) => parent[name])
        .map((name) => [name, parent[name]]),
    ),
    DOTENV_CONFIG_PATH: fileURLToPath(
      new URL('../test/never-load-operator-environment', import.meta.url),
    ),
    APP_ENV: 'staging',
    NODE_ENV: 'test',
  };
}
