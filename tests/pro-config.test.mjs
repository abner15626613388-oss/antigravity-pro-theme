import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProConfigEngine } from '../core/daemon/pro-config.mjs';

test('pro-config validates allowlisted updates, persists atomically, ignores unknown keys, and resets cleanly', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pro-config-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const engine = createProConfigEngine({ rootDir: dir });

  const initial = engine.handleRequest({ action: 'get' });
  assert.equal(initial.ok, true);
  assert.equal(initial.config.preset, 'linear-light');
  assert.equal(initial.config.quotaStyle, 'segments');
  assert.equal(initial.config.quotaOtherStyle, 'lines');
  assert.equal(initial.config.modules.quotaSidebar, true);
  assert.equal(initial.config.modules.proSettings, true);

  const updated = engine.handleRequest({
    action: 'update',
    patch: {
      preset: 'codex-dark',
      quotaStyle: 'rings',
      quotaOtherStyle: 'rows',
      chatFontSize: '15px',
      autoUpdate: true,
      modules: {
        skillDex: false,
        quotaSidebar: true,
        __proto__: false,
        maliciousFlag: true
      }
    }
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.changed, true);
  assert.equal(updated.config.preset, 'codex-dark');
  assert.equal(updated.config.quotaStyle, 'rings');
  assert.equal(updated.config.quotaOtherStyle, 'rows');
  assert.equal(updated.config.themeVars['--ag-chat-font-size'], '15px');
  assert.equal(updated.config.autoUpdate, true);
  assert.equal(updated.config.modules.skillDex, false);
  assert.equal(Object.hasOwn(updated.config.modules, 'maliciousFlag'), false);

  // Invalid values should be ignored without corrupting persisted config
  const rejected = engine.handleRequest({
    action: 'update',
    patch: {
      preset: 'invalid-preset',
      quotaStyle: 'nonexistent',
      chatFontSize: '999px; background: url(evil)'
    }
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.changed, false);
  assert.equal(rejected.config.preset, 'codex-dark');
  assert.equal(rejected.config.quotaStyle, 'rings');
  assert.equal(rejected.config.themeVars['--ag-chat-font-size'], '15px');

  // Reset restores defaults cleanly
  const reset = engine.handleRequest({ action: 'reset' });
  assert.equal(reset.ok, true);
  assert.equal(reset.changed, true);
  assert.equal(reset.config.preset, 'linear-light');
  assert.equal(reset.config.quotaStyle, 'segments');
  assert.equal(reset.config.modules.skillDex, true);
  assert.equal(reset.config.themeVars['--ag-chat-font-size'], undefined);
});
