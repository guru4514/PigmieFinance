import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  realpathSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openMonitorState } from './monitor-state.mjs';
function fixture(work) {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), 'pigmie-state-')));
  try {
    work(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
test('overlapping and interrupted runners cannot delete another owner lock', () =>
  fixture((directory) => {
    const state = openMonitorState(directory);
    assert.throws(() => openMonitorState(directory));
    assert.equal(existsSync(join(directory, 'monitor.lock')), true);
    state.close();
    state.close();
    writeFileSync(join(directory, 'monitor.lock'), 'dead-owner-needs-review');
    assert.throws(() => openMonitorState(directory));
    assert.equal(
      readFileSync(join(directory, 'monitor.lock'), 'utf8'),
      'dead-owner-needs-review',
    );
  }));
test('incident state survives cold restart without losing the original first-seen evidence', () =>
  fixture((directory) => {
    const document = {
      version: 1,
      active: {
        'api:API_UNREACHABLE': {
          firstSeen: '2026-10-15T00:00:00Z',
          lastSeen: '2026-10-15T00:00:00Z',
        },
      },
      history: [],
    };
    const first = openMonitorState(directory);
    try {
      first.write(document);
    } finally {
      first.close();
    }
    const restarted = openMonitorState(directory);
    try {
      assert.deepEqual(restarted.read(), document);
    } finally {
      restarted.close();
    }
  }));
test('corrupt state is preserved for review and never silently treated as healthy', () =>
  fixture((directory) => {
    writeFileSync(join(directory, 'state.json'), '{broken');
    const state = openMonitorState(directory);
    try {
      assert.throws(() => state.read());
    } finally {
      state.close();
    }
    assert.equal(
      readFileSync(join(directory, 'state.json'), 'utf8'),
      '{broken',
    );
  }));
test('failed state replacement reports failure and removes only its own temporary file', () =>
  fixture((directory) => {
    mkdirSync(join(directory, 'state.json'));
    writeFileSync(
      join(directory, 'state.json', 'preserved'),
      'previous-evidence',
    );
    const state = openMonitorState(directory);
    try {
      assert.throws(() => state.write({ version: 1, active: {}, history: [] }));
    } finally {
      state.close();
    }
    assert.equal(
      readFileSync(join(directory, 'state.json', 'preserved'), 'utf8'),
      'previous-evidence',
    );
    assert.deepEqual(readdirSync(directory), ['state.json']);
  }));
