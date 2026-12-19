import {
  openSync,
  closeSync,
  fsyncSync,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
  unlinkSync,
  realpathSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export function openMonitorState(directory) {
  const lockPath = join(directory, 'monitor.lock');
  // Never remove a lock acquired by another runner, including after a crash.
  const lock = openSync(lockPath, 'wx', 0o600);
  let temp,
    closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      if (temp) unlinkSync(temp);
    } finally {
      try {
        closeSync(lock);
      } finally {
        unlinkSync(lockPath);
      }
    }
  };
  try {
    writeFileSync(lock, String(process.pid));
    fsyncSync(lock);
  } catch (error) {
    close();
    throw error;
  }
  const statePath = join(directory, 'state.json');
  return {
    read() {
      if (!existsSync(statePath))
        return { version: 1, active: {}, history: [] };
      if (realpathSync(statePath) !== statePath)
        throw new Error('Unsafe monitor state');
      if (statSync(statePath).size > 1024 * 1024)
        throw new Error('Monitor state requires review');
      const bytes = readFileSync(statePath);
      if (bytes.length > 1024 * 1024)
        throw new Error('Monitor state requires review');
      const state = JSON.parse(bytes.toString('utf8'));
      if (!Array.isArray(state.history) || state.history.length > 1000)
        throw new Error('Invalid monitor history');
      return state;
    },
    write(document) {
      if (closed) throw new Error('Monitor state is closed');
      temp = join(directory, 'state-' + randomUUID() + '.tmp');
      const output = openSync(temp, 'wx', 0o600);
      try {
        writeFileSync(output, JSON.stringify(document));
        fsyncSync(output);
      } finally {
        closeSync(output);
      }
      renameSync(temp, statePath);
      temp = undefined;
    },
    close,
  };
}
