import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { e2eEnvironment } from './e2e-environment.mjs';

const cwd = fileURLToPath(new URL('../', import.meta.url));
// dotenv/config is imported by production JWT verification. Never load operator
// files or inherited NODE_OPTIONS/SMTP/provider/database credentials in this test.
const child = spawn(
  process.execPath,
  [
    '--experimental-vm-modules',
    'node_modules/jest/bin/jest.js',
    '--config',
    'test/jest-e2e.json',
    ...process.argv.slice(2),
  ],
  { cwd, env: e2eEnvironment(), stdio: 'inherit', windowsHide: true },
);
child.once('error', () => {
  console.error('End-to-end test process could not start.');
  process.exitCode = 1;
});
child.once('close', (code) => {
  process.exitCode = code ?? 1;
});
