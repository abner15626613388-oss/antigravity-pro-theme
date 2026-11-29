/**
 * core/daemon/pro-config.mjs — Safe allowlist-validated user/config.json manager
 * Powers the built-in Visual Theme Settings modal via CDP binding (__agProConfigRequest).
 */
import fs from 'node:fs';
import path from 'node:path';
import { stripUtf8Bom } from '../shared.mjs';

export const ALLOWED_PRESETS = Object.freeze(['linear-light', 'linear-dark', 'codex-light', 'codex-dark']);
export const ALLOWED_QUOTA_STYLES = Object.freeze(['segments', 'bar', 'rings', 'gauge', 'dots', 'compact']);
export const ALLOWED_QUOTA_OTHER_STYLES = Object.freeze(['lines', 'text', 'segments', 'rings', 'rows', 'hidden']);
export const ALLOWED_FONT_SIZES = Object.freeze(['', '13px', '14px', '15px', '16px', '17px']);
export const ALLOWED_MODULE_KEYS = Object.freeze([
  'theme',
  'i18n',
  'metrics',
  'quotaSidebar',
  'composerQuotaBadge',
  'proSettings',
  'promptSuggestions',
  'projectHider',
  'skillDex',
  'worktreeCleaner',
  'conversationFork',
  'accountSwitcher',
  'folderDrop',
  'quotaResume',
  'deadlockHealer',
  'zoomShortcuts',
  'cdpAutoRelaunch',
  'customCss',
  'customJs'
]);

const PRESET_SET = new Set(ALLOWED_PRESETS);
const QUOTA_STYLE_SET = new Set(ALLOWED_QUOTA_STYLES);
const QUOTA_OTHER_SET = new Set(ALLOWED_QUOTA_OTHER_STYLES);
const FONT_SIZE_SET = new Set(ALLOWED_FONT_SIZES);
const MODULE_KEY_SET = new Set(ALLOWED_MODULE_KEYS);

export function createDefaultProConfig() {
  return {
    enabled: true,
    autoUpdate: false,
    channel: 'auto',
    preset: 'linear-light',
    quotaStyle: 'segments',
    quotaOtherStyle: 'lines',
    telemetryLayout: 'compact',
    telemetryCacheMode: 'session',
    contextLimit: 'auto',
    promptSuggestionModel: 'gemini-3.8-flash-low',
    modules: {
      theme: true,
      i18n: true,
      metrics: true,
      quotaSidebar: true,
      composerQuotaBadge: false,
      proSettings: true,
      promptSuggestions: true,
      projectHider: true,
      skillDex: true,
      worktreeCleaner: true,
      accountSwitcher: true,
      conversationFork: true,
      folderDrop: true,
      quotaResume: true,
      deadlockHealer: true,
      zoomShortcuts: true,
      cdpAutoRelaunch: true,
      customCss: true,
      customJs: true
    },
    themeVars: {}
  };
}

export function createProConfigEngine({ rootDir }) {
  const configPath = path.join(rootDir, 'user', 'config.json');

  function readConfig() {
    const defaults = createDefaultProConfig();
    if (!fs.existsSync(configPath)) return defaults;
    try {
      const raw = JSON.parse(stripUtf8Bom(fs.readFileSync(configPath, 'utf8')));
      if (!raw || typeof raw !== 'object') return defaults;
      const merged = {
        ...defaults,
        ...raw,
        modules: {
          ...defaults.modules,
          ...(raw.modules && typeof raw.modules === 'object' ? raw.modules : {})
        },
        themeVars: {
          ...(raw.themeVars && typeof raw.themeVars === 'object' ? raw.themeVars : {})
        }
      };
      if (!PRESET_SET.has(merged.preset)) merged.preset = defaults.preset;
      if (!QUOTA_STYLE_SET.has(merged.quotaStyle)) merged.quotaStyle = defaults.quotaStyle;
      if (!QUOTA_OTHER_SET.has(merged.quotaOtherStyle)) merged.quotaOtherStyle = defaults.quotaOtherStyle;
      return merged;
    } catch {
      return defaults;
    }
  }

  function writeConfigAtomic(cfg) {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    const tmpPath = `${configPath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    fs.renameSync(tmpPath, configPath);
  }

  function handleRequest(req = {}) {
    const action = String(req?.action || 'get').trim();
    if (action === 'get') {
      return { ok: true, config: readConfig() };
    }
    if (action === 'reset') {
      const current = readConfig();
      const next = createDefaultProConfig();
      next.channel = current.channel || 'auto';
      writeConfigAtomic(next);
      return { ok: true, changed: true, config: next };
    }
    if (action === 'update') {
      const patch = req?.patch && typeof req.patch === 'object' ? req.patch : {};
      const next = readConfig();
      let changed = false;

      if (typeof patch.preset === 'string' && PRESET_SET.has(patch.preset) && next.preset !== patch.preset) {
        next.preset = patch.preset;
        changed = true;
      }
      if (
        typeof patch.quotaStyle === 'string' &&
        QUOTA_STYLE_SET.has(patch.quotaStyle) &&
        next.quotaStyle !== patch.quotaStyle
      ) {
        next.quotaStyle = patch.quotaStyle;
        changed = true;
      }
      if (
        typeof patch.quotaOtherStyle === 'string' &&
        QUOTA_OTHER_SET.has(patch.quotaOtherStyle) &&
        next.quotaOtherStyle !== patch.quotaOtherStyle
      ) {
        next.quotaOtherStyle = patch.quotaOtherStyle;
        changed = true;
      }
      if (typeof patch.autoUpdate === 'boolean' && next.autoUpdate !== patch.autoUpdate) {
        next.autoUpdate = patch.autoUpdate;
        changed = true;
      }
      if (typeof patch.chatFontSize === 'string' && FONT_SIZE_SET.has(patch.chatFontSize)) {
        const curSize = String(next.themeVars?.['--ag-chat-font-size'] || '');
        if (curSize !== patch.chatFontSize) {
          if (!next.themeVars || typeof next.themeVars !== 'object') next.themeVars = {};
          if (patch.chatFontSize) {
            next.themeVars['--ag-chat-font-size'] = patch.chatFontSize;
          } else {
            delete next.themeVars['--ag-chat-font-size'];
          }
          changed = true;
        }
      }
      if (patch.modules && typeof patch.modules === 'object') {
        if (!next.modules || typeof next.modules !== 'object') next.modules = {};
        for (const [k, v] of Object.entries(patch.modules)) {
          if (!MODULE_KEY_SET.has(k) || typeof v !== 'boolean') continue;
          if (next.modules[k] !== v) {
            next.modules[k] = v;
            changed = true;
          }
        }
      }

      if (changed) {
        writeConfigAtomic(next);
      }
      return { ok: true, changed, config: next };
    }
    return { ok: false, error: `Unknown config action: ${action}` };
  }

  return {
    readConfig,
    handleRequest
  };
}
