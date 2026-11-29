/**
 * Part 56: 左侧栏实时 5 小时（5h）与周用量（7d）双窗口配额卡片
 *
 * - 通过 Antigravity 内置 cloudCodeService.retrieveUserQuotaSummary 读取实时配额
 * - 挂载于 #isdou-t3-sidebar-footer 正上方（降级回退至原生设置按钮上方）
 * - 支持 6 种主池样式（segments | bar | rings | gauge | dots | compact）与 6 种其他池样式
 * - 联动内置可视化设置面板（window.__ag_set_quota_style / __ag_set_quota_other_style）与切号事件
 */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.quotaSidebar !== false) {
    (function initProSidebarQuota() {
      const AG_QUOTA_STYLES = ['segments', 'bar', 'rings', 'gauge', 'dots', 'compact'];
      const AG_QUOTA_OTHER_STYLES = ['lines', 'text', 'segments', 'rings', 'rows', 'hidden'];
      const GENERIC_QUOTA_POOL_WORDS = new Set([
        'gemini', 'claude', 'gpt', 'openai', 'anthropic', 'google',
        'model', 'models', 'pool', 'quota', 'group', 'and', 'or',
        'other', 'others', 'all', 'default', 'general', 'experimental',
        'third', 'party', '3p'
      ]);

      const FETCH_INTERVAL_MS = 60000;
      const TICK_INTERVAL_MS = 30000;
      const FORCE_COOLDOWN_MS = 30000;
      const FORCE_POLL_INTERVAL_MS = 180000;
      const WAKE_CACHE_COOLDOWN_MS = 10000;
      const CLICK_FORCE_COOLDOWN_MS = 5000;

      function normalizeQuotaStyle(raw) {
        const s = String(raw || '').trim().toLowerCase();
        return AG_QUOTA_STYLES.includes(s) ? s : 'segments';
      }

      function normalizeQuotaOtherStyle(raw) {
        const s = String(raw || '').trim().toLowerCase();
        return AG_QUOTA_OTHER_STYLES.includes(s) ? s : 'lines';
      }

      function escHtml(s) {
        return String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function isZhUi() {
        return MODULES.i18n !== false;
      }

      function parseQuotaResetMs(resetTime) {
        if (!resetTime || typeof resetTime !== 'object') return null;
        const rawSec = resetTime.seconds;
        if (rawSec === undefined || rawSec === null || rawSec === '') return null;
        const sec = Number(rawSec);
        if (!Number.isFinite(sec) || sec <= 0) return null;
        const nanos = Number(resetTime.nanos || 0);
        const ms = sec * 1000 + (Number.isFinite(nanos) ? Math.floor(nanos / 1e6) : 0);
        return Number.isFinite(ms) && ms > 0 ? ms : null;
      }

      function formatShortPoolLabel(displayName) {
        const raw = String(displayName || '').trim();
        if (!raw) return 'Quota';
        if (/^gemini(?:\s+models?)?$/i.test(raw)) return 'Gemini';
        if (/claude/i.test(raw) && /gpt/i.test(raw)) return 'Claude·GPT';
        const cleaned = raw
          .replace(/\s+models?$/i, '')
          .replace(/\s*(?:and|&|\/)\s*/gi, '·')
          .replace(/\s+/g, ' ')
          .trim();
        return cleaned.length > 18 ? cleaned.slice(0, 17) + '…' : cleaned || raw;
      }

      function extractGroupModelNames(description) {
        const desc = String(description || '');
        const m = desc.match(/models\s+within\s+this\s+group\s*:\s*([^\n]+)/i);
        if (!m || !m[1]) return [];
        return m[1].replace(/\.\s*$/, '').split(',').map((s) => s.trim()).filter(Boolean);
      }

      function parseQuotaBucket(rawBucket) {
        if (!rawBucket || typeof rawBucket !== 'object' || rawBucket.disabled === true) return null;
        const win = String(rawBucket.window || '').trim().toLowerCase();
        if (win !== '5h' && win !== 'weekly') return null;
        const rem = rawBucket.remaining;
        if (!rem || rem.case !== 'remainingFraction') return null;
        const frac = Number(rem.value);
        if (!Number.isFinite(frac)) return null;
        const clampedFrac = Math.max(0, Math.min(1, frac));
        return {
          window: win,
          remainingFraction: clampedFrac,
          pct: Math.round(clampedFrac * 100),
          resetMs: parseQuotaResetMs(rawBucket.resetTime)
        };
      }

      function parseQuotaSummary(rawResponse) {
        if (!rawResponse || typeof rawResponse !== 'object') return [];
        const inner = rawResponse.response && typeof rawResponse.response === 'object' ? rawResponse.response : rawResponse;
        const rawGroups = Array.isArray(inner.groups) ? inner.groups : [];
        const groups = [];
        for (let i = 0; i < rawGroups.length; i++) {
          const g = rawGroups[i];
          if (!g || typeof g !== 'object') continue;
          const rawBuckets = Array.isArray(g.buckets) ? g.buckets : [];
          let fiveHour = null;
          let weekly = null;
          for (let j = 0; j < rawBuckets.length; j++) {
            const parsed = parseQuotaBucket(rawBuckets[j]);
            if (!parsed) continue;
            if (parsed.window === '5h' && !fiveHour) fiveHour = parsed;
            if (parsed.window === 'weekly' && !weekly) weekly = parsed;
          }
          if (!fiveHour && !weekly) continue;
          const displayName = String(g.displayName || '').trim();
          const description = String(g.description || '').trim();
          groups.push({
            displayName,
            shortLabel: formatShortPoolLabel(displayName),
            description,
            models: extractGroupModelNames(description),
            fiveHour,
            weekly
          });
        }
        return groups;
      }

      function quotaModelMatchKey(label) {
        if (typeof normalizeModelMatchKey === 'function') return normalizeModelMatchKey(label);
        return String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      }

      function stripQuotaEffortSuffix(label) {
        return String(label || '')
          .replace(/(?:\s*[（(]?\s*(?:extra[\s_-]*high|x[\s_-]*high|minimal|low|medium|high|max|thinking)\s*[）)]?\s*)+$/i, '')
          .trim();
      }

      function scoreQuotaModelMatch(modelKey, modelBaseKey, rawModelTokens, itemName) {
        const itemKey = quotaModelMatchKey(itemName);
        if (!modelKey || !itemKey) return 0;
        if (modelKey === itemKey || (modelBaseKey && modelBaseKey === itemKey)) return 1000 + itemKey.length;
        if (
          modelKey.startsWith(itemKey) ||
          itemKey.startsWith(modelKey) ||
          (modelBaseKey && (modelBaseKey.startsWith(itemKey) || itemKey.startsWith(modelBaseKey)))
        ) {
          return 700 + Math.min((modelBaseKey || modelKey).length, itemKey.length);
        }
        if (
          modelKey.includes(itemKey) ||
          itemKey.includes(modelKey) ||
          (modelBaseKey && (modelBaseKey.includes(itemKey) || itemKey.includes(modelBaseKey)))
        ) {
          return 400 + Math.min((modelBaseKey || modelKey).length, itemKey.length);
        }
        const itemTokens = String(itemName || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t && t.length >= 2);
        if (rawModelTokens.length > 0 && itemTokens.length > 0) {
          let overlap = 0;
          for (let i = 0; i < rawModelTokens.length; i++) {
            if (itemTokens.includes(rawModelTokens[i])) overlap++;
          }
          if (overlap >= 2) return 150 * overlap;
        }
        return 0;
      }

      function extractQuotaDisplayNameCandidate(displayName) {
        const cleaned = String(displayName || '').trim().replace(/\s+models?$/i, '').trim();
        if (!cleaned) return '';
        const tokens = cleaned.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
        if (tokens.length === 0 || !tokens.some((t) => !GENERIC_QUOTA_POOL_WORDS.has(t))) return '';
        return cleaned;
      }

      function matchActiveQuotaGroupIndex(groups, modelLabel) {
        if (!Array.isArray(groups) || groups.length === 0) return -1;
        const rawLabel = String(modelLabel || '').trim();
        if (!rawLabel) return 0;

        const modelKey = quotaModelMatchKey(rawLabel);
        const modelBaseKey = quotaModelMatchKey(stripQuotaEffortSuffix(rawLabel));
        const rawModelTokens = stripQuotaEffortSuffix(rawLabel)
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t && t.length >= 2);

        let bestIdx = -1;
        let bestScore = 0;
        let bestFromModels = false;
        for (let i = 0; i < groups.length; i++) {
          const g = groups[i];
          const models = Array.isArray(g.models) ? g.models : extractGroupModelNames(g.description);
          let modelBest = 0;
          for (let j = 0; j < models.length; j++) {
            const sc = scoreQuotaModelMatch(modelKey, modelBaseKey, rawModelTokens, models[j]);
            if (sc > modelBest) modelBest = sc;
          }
          const nameCandidate = extractQuotaDisplayNameCandidate(g.displayName);
          const nameScore = nameCandidate
            ? scoreQuotaModelMatch(modelKey, modelBaseKey, rawModelTokens, nameCandidate)
            : 0;
          const groupBest = modelBest >= nameScore ? modelBest : nameScore;
          const groupFromModels = modelBest >= nameScore && modelBest > 0;
          if (
            groupBest > bestScore ||
            (groupBest > 0 && groupBest === bestScore && groupFromModels && !bestFromModels)
          ) {
            bestScore = groupBest;
            bestFromModels = groupFromModels;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) return bestIdx;

        const genericGeminiIdx = groups.findIndex((g) => /^gemini(?:\s+models?)?$/i.test(String(g.displayName || '').trim()));
        const geminiIdx = genericGeminiIdx >= 0 ? genericGeminiIdx : groups.findIndex((g) => /gemini/i.test(g.displayName || ''));
        const genericNonGeminiIdx = groups.findIndex((g) => {
          const dn = String(g.displayName || '').trim();
          return dn && !/gemini/i.test(dn) && !extractQuotaDisplayNameCandidate(dn);
        });
        const nonGeminiIdx = genericNonGeminiIdx >= 0 ? genericNonGeminiIdx : groups.findIndex((g) => !/gemini/i.test(g.displayName || ''));
        if (/gemini|orchestrator|neon|carbon|argon|hydrogen/i.test(rawLabel)) {
          return geminiIdx >= 0 ? geminiIdx : 0;
        }
        return nonGeminiIdx >= 0 ? nonGeminiIdx : 0;
      }

      function classifyQuotaLevel(pct) {
        const p = Number(pct);
        if (!Number.isFinite(p)) return 'ok';
        if (p <= 10) return 'crit';
        if (p <= 30) return 'low';
        return 'ok';
      }

      function computeQuotaSegments(pct) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        const out = [];
        for (let i = 0; i < 5; i++) {
          out.push(Math.round(Math.max(0, Math.min(1, (clamped - i * 20) / 20)) * 10000) / 100);
        }
        return out;
      }

      function computeQuotaDotLevels(pct, count = 20) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        const step = 100 / count;
        const out = [];
        for (let i = 0; i < count; i++) {
          const rem = clamped - i * step;
          if (rem >= step * 0.75) out.push('full');
          else if (rem > 0) out.push('part');
          else out.push('empty');
        }
        return out;
      }

      function formatQuotaResetDetail(resetMs, remainingFraction, isZh, nowMs = Date.now()) {
        const frac = Number(remainingFraction);
        if (Number.isFinite(frac) && frac >= 0.9999) return '—';
        if (!Number.isFinite(resetMs) || resetMs <= 0) return '—';
        const diffMs = resetMs - nowMs;
        if (diffMs <= 0) return '—';
        const totalMinutes = Math.floor(diffMs / 60000);
        if (totalMinutes < 24 * 60) {
          const mins = Math.max(1, totalMinutes);
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          if (isZh) {
            if (h > 0 && m > 0) return h + ' 小时 ' + m + ' 分后';
            if (h > 0) return h + ' 小时后';
            return m + ' 分钟后';
          }
          if (h > 0 && m > 0) return 'in ' + h + 'h ' + m + 'm';
          if (h > 0) return 'in ' + h + 'h';
          return 'in ' + m + 'm';
        }
        const d = new Date(resetMs);
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        if (diffMs < 7 * 24 * 3600 * 1000) {
          const zhDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
          const enDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          return (isZh ? zhDays : enDays)[d.getDay()] + ' ' + hh + ':' + mm;
        }
        return d.getMonth() + 1 + '/' + d.getDate() + ' ' + hh + ':' + mm;
      }

      function formatQuotaCountdownLabel(bucket, isZh, nowMs = Date.now(), compact = false) {
        if (!bucket) return '';
        const frac = Number(bucket.remainingFraction);
        if (Number.isFinite(frac) && frac >= 0.9999) return isZh ? '满额' : 'Full';
        if (!Number.isFinite(bucket.resetMs) || bucket.resetMs <= 0) return '—';
        const diffMs = bucket.resetMs - nowMs;
        if (diffMs <= 0) return '—';
        const totalMinutes = Math.floor(diffMs / 60000);
        if (totalMinutes < 24 * 60) {
          const mins = Math.max(1, totalMinutes);
          const h = Math.floor(mins / 60);
          const m = mins % 60;
          const hhmm = h + ':' + String(m).padStart(2, '0');
          if (compact) return isZh ? hhmm + ' 后' : hhmm;
          return isZh ? hhmm + ' 后重置' : 'resets ' + hhmm;
        }
        const detail = formatQuotaResetDetail(bucket.resetMs, bucket.remainingFraction, isZh, nowMs);
        if (detail === '—') return '—';
        if (compact) return detail;
        return isZh ? detail + ' 重置' : 'resets ' + detail;
      }

      function formatQuotaModelShort(modelLabel) {
        let s = String(modelLabel || '').replace(/\s+/g, ' ').trim();
        if (!s) return '';
        s = s.replace(/\.\s+[\s\S]*$/, '').replace(/[。，,]\s*[\s\S]*$/, '').trim();
        s = s.replace(/\s*[（(][^）)]*[）)]\s*$/g, '').trim();
        s = s.replace(/^(?:claude|gemini|gpt)\s+/i, '').trim();
        s = stripQuotaEffortSuffix(s) || s;
        return s.length > 18 ? s.slice(0, 17) + '…' : s;
      }

      function hasExpiredQuotaBucket(groups, nowMs = Date.now()) {
        if (!Array.isArray(groups) || groups.length === 0) return false;
        for (let i = 0; i < groups.length; i++) {
          const g = groups[i];
          if (!g || typeof g !== 'object') continue;
          for (const b of [g.fiveHour, g.weekly]) {
            if (!b || typeof b !== 'object') continue;
            if (Number.isFinite(b.remainingFraction) && b.remainingFraction >= 0.9999) continue;
            if (Number.isFinite(b.resetMs) && b.resetMs > 0 && nowMs >= b.resetMs) return true;
          }
        }
        return false;
      }

      function readCurrentModelLabel() {
        try {
          if (typeof getSelectedModelLabel === 'function') {
            const lbl = getSelectedModelLabel();
            if (lbl) return lbl;
          }
          const el = document.querySelector('[data-testid="model-selector-trigger"]');
          if (!el) return '';
          const fk = Object.keys(el).find(
            (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
          );
          if (fk && el[fk]) {
            let f = el[fk];
            for (let i = 0; i < 12 && f; i++, f = f.return) {
              if (f.memoizedProps?.selectedModel?.label) return String(f.memoizedProps.selectedModel.label).trim();
            }
          }
          return String(el.innerText || '').trim();
        } catch {
          return '';
        }
      }

      const bootUserCfg = boot.userConfig && typeof boot.userConfig === 'object' ? boot.userConfig : {};
      let currentStyle = normalizeQuotaStyle(bootUserCfg.quotaStyle || boot.quotaStyle || 'segments');
      let otherStyle = normalizeQuotaOtherStyle(bootUserCfg.quotaOtherStyle || boot.quotaOtherStyle || 'lines');

      let disposed = false;
      let cachedService = null;
      let tappedService = null;
      let tappedOriginal = null;
      let tappedWrapper = null;
      let tappedHadOwnProp = false;
      let internalFetchDepth = 0;
      let fetchInFlight = false;
      let pendingForceRefresh = false;
      let pendingForceManual = false;
      let hasDoneInitialForceRefresh = false;
      let lastFetchAt = 0;
      let lastForceFetchAt = 0;
      let lastGroups = null;
      let lastModelLabel = '';
      let fetchTimer = null;
      let tickTimer = null;
      let obsTimer = null;
      let clickCheckTimer = null;

      function cleanupQuotaDom() {
        try {
          const el = document.getElementById('ag-quota');
          if (el) el.remove();
        } catch {}
      }

      function untapCloudCodeService() {
        if (tappedService && tappedOriginal && tappedWrapper) {
          try {
            if (tappedService.retrieveUserQuotaSummary === tappedWrapper) {
              if (tappedHadOwnProp) tappedService.retrieveUserQuotaSummary = tappedOriginal;
              else delete tappedService.retrieveUserQuotaSummary;
            }
          } catch {}
        }
        tappedService = null;
        tappedOriginal = null;
        tappedWrapper = null;
        tappedHadOwnProp = false;
      }

      function tapCloudCodeService(svc) {
        if (!svc || typeof svc.retrieveUserQuotaSummary !== 'function') return;
        if (svc === tappedService && svc.retrieveUserQuotaSummary === tappedWrapper) return;
        untapCloudCodeService();
        const hadOwnProp = Object.prototype.hasOwnProperty.call(svc, 'retrieveUserQuotaSummary');
        const desc = hadOwnProp ? Object.getOwnPropertyDescriptor(svc, 'retrieveUserQuotaSummary') : null;
        if (desc && (!desc.writable || !desc.configurable)) return;
        if (!hadOwnProp && !Object.isExtensible(svc)) return;
        const orig = svc.retrieveUserQuotaSummary;
        const wrapper = function proQuotaTappedRetrieve(forceRefresh) {
          const p = orig.apply(this, arguments);
          if (!disposed && internalFetchDepth === 0 && p && typeof p.then === 'function') {
            p.then(
              (res) => {
                if (disposed) return;
                const now = Date.now();
                if (forceRefresh === true) {
                  lastForceFetchAt = now;
                  hasDoneInitialForceRefresh = true;
                }
                applyQuotaResponse(res, now);
              },
              () => {}
            );
          }
          return p;
        };
        try {
          svc.retrieveUserQuotaSummary = wrapper;
          tappedService = svc;
          tappedOriginal = orig;
          tappedWrapper = wrapper;
          tappedHadOwnProp = hadOwnProp;
        } catch {}
      }

      function extractCloudCodeFromFiber(fiber) {
        let f = fiber;
        for (let i = 0; f && i < 120; i++, f = f.return) {
          const v = f.memoizedProps && f.memoizedProps.value;
          const svcFromProps = v && v.core && v.core.cloudCodeService;
          if (svcFromProps && typeof svcFromProps.retrieveUserQuotaSummary === 'function') {
            return svcFromProps;
          }
          let dep = f.dependencies?.firstContext;
          while (dep) {
            const svcFromCtx = dep.memoizedValue?.core?.cloudCodeService;
            if (svcFromCtx && typeof svcFromCtx.retrieveUserQuotaSummary === 'function') {
              return svcFromCtx;
            }
            dep = dep.next;
          }
        }
        return null;
      }

      function findCloudCodeService() {
        if (cachedService && typeof cachedService.retrieveUserQuotaSummary === 'function') {
          tapCloudCodeService(cachedService);
          return cachedService;
        }
        try {
          const priorityAnchors = [
            document.querySelector('.bg-sidebar'),
            document.querySelector('.surface-composer'),
            document.querySelector('[data-testid="model-selector-trigger"]'),
            document.getElementById('root')?.firstElementChild,
            document.getElementById('root')
          ];
          for (const el of priorityAnchors) {
            if (!el) continue;
            const fk = Object.keys(el).find(
              (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
            );
            if (!fk) continue;
            const svc = extractCloudCodeFromFiber(el[fk]);
            if (svc) {
              cachedService = svc;
              tapCloudCodeService(svc);
              return svc;
            }
          }
          const els = document.querySelectorAll('body *');
          const limit = Math.min(els.length, 300);
          for (let n = 0; n < limit; n++) {
            const el = els[n];
            if (!el) continue;
            const fk = Object.keys(el).find(
              (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
            );
            if (!fk) continue;
            const svc = extractCloudCodeFromFiber(el[fk]);
            if (svc) {
              cachedService = svc;
              tapCloudCodeService(svc);
              return svc;
            }
          }
        } catch {}
        return null;
      }

      function resolveMountPoint() {
        const footer = document.getElementById('isdou-t3-sidebar-footer');
        if (footer && footer.parentElement) {
          return { parent: footer.parentElement, before: footer };
        }
        const sidebar = document.querySelector('aside.bg-sidebar, .bg-sidebar:not([data-has-browser-hole="true"])');
        if (sidebar) {
          const settingsBtn = sidebar.querySelector('[data-testid="settings-button"]');
          if (settingsBtn && settingsBtn.parentElement) {
            const rect = settingsBtn.parentElement.getBoundingClientRect();
            if (rect.left >= 0 && rect.width > 40) {
              return { parent: settingsBtn.parentElement, before: settingsBtn };
            }
          }
          return { parent: sidebar, before: null };
        }
        return null;
      }

      function onQuotaClick(e) {
        if (disposed) return;
        e.preventDefault();
        e.stopPropagation();
        const el = document.getElementById('ag-quota');
        if (el) el.classList.add('is-refreshing');
        void fetchQuota(true, { manual: true }).finally(() => {
          const cur = document.getElementById('ag-quota');
          if (cur) cur.classList.remove('is-refreshing');
        });
      }

      function ensureQuotaMount() {
        const mp = resolveMountPoint();
        if (!mp || !mp.parent) return null;
        let el = document.getElementById('ag-quota');
        if (!el) {
          el = document.createElement('div');
          el.id = 'ag-quota';
          el.className = 'ag-quota';
          el.setAttribute('data-ag-i18n-exclude', 'true');
          el.setAttribute('data-style', currentStyle);
          el.setAttribute('role', 'button');
          el.tabIndex = 0;
        }
        if (!el.__proQuotaBound) {
          el.__proQuotaBound = true;
          el.addEventListener('click', onQuotaClick);
          el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') onQuotaClick(e);
          });
        }
        const alreadyPositioned =
          el.parentElement === mp.parent &&
          (mp.before ? el.nextElementSibling === mp.before : mp.parent.lastElementChild === el);
        if (!alreadyPositioned) {
          try {
            if (mp.before) mp.parent.insertBefore(el, mp.before);
            else mp.parent.appendChild(el);
          } catch {
            return null;
          }
        }
        return el;
      }

      function wl(label) {
        return '<span class="ag-quota-wl">' + escHtml(label) + '</span>';
      }

      function buildFiveSegBarHtml(pct, level) {
        const segs = computeQuotaSegments(pct);
        let segsHtml = '';
        for (let i = 0; i < segs.length; i++) {
          segsHtml += '<span class="ag-quota-seg"><span class="ag-quota-seg-fill" style="width:' + segs[i] + '%"></span></span>';
        }
        return '<div class="ag-quota-bar" data-level="' + level + '">' + segsHtml + '</div>';
      }

      function buildContinuousBarHtml(pct, level, extraClass = '') {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        return (
          '<div class="ag-quota-cbar' +
          (extraClass ? ' ' + extraClass : '') +
          '" data-level="' +
          level +
          '"><span class="ag-quota-cbar-fill" style="width:' +
          clamped +
          '%"></span></div>'
        );
      }

      function buildDotMatrixHtml(pct, level) {
        const dots = computeQuotaDotLevels(pct, 20);
        let html = '';
        for (let i = 0; i < dots.length; i++) {
          html += '<span class="ag-quota-dot" data-state="' + (dots[i] === 'empty' ? 'empty' : 'full') + '"></span>';
        }
        return '<div class="ag-quota-dots" data-level="' + level + '">' + html + '</div>';
      }

      function buildCompactTicksHtml(pct, level) {
        const segs = computeQuotaSegments(pct);
        let html = '';
        for (let i = 0; i < segs.length; i++) {
          html += '<span class="ag-quota-vtick"><span class="ag-quota-vtick-fill" style="width:' + segs[i] + '%"></span></span>';
        }
        return '<span class="ag-quota-vticks" data-level="' + level + '">' + html + '</span>';
      }

      function buildMiniSegHtml(pct, level) {
        const segs = computeQuotaSegments(pct);
        let html = '';
        for (let i = 0; i < segs.length; i++) {
          html += '<span class="ag-quota-ms"><span style="width:' + segs[i] + '%"></span></span>';
        }
        return '<span class="ag-quota-mseg" data-level="' + level + '">' + html + '</span>';
      }

      function buildRingSvgHtml(pct, level, size = 24) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        return (
          '<svg class="ag-quota-ring-svg" data-level="' + level + '" width="' + size + '" height="' + size +
          '" viewBox="0 0 36 36" aria-hidden="true"><circle class="ag-quota-ring-track" cx="18" cy="18" r="14.5"/>' +
          (clamped > 0
            ? '<circle class="ag-quota-ring-arc" cx="18" cy="18" r="14.5" pathLength="100" stroke-dasharray="' + clamped + ' 100"/>'
            : '') +
          '</svg>'
        );
      }

      function buildGaugeSvgHtml(pct, level) {
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        return (
          '<svg class="ag-quota-gauge-svg" data-level="' + level + '" width="56" height="30" viewBox="0 0 56 30" aria-hidden="true">' +
          '<path class="ag-quota-gauge-track" d="M4 27 A24 24 0 0 1 52 27"/>' +
          (clamped > 0
            ? '<path class="ag-quota-gauge-arc" pathLength="100" stroke-dasharray="' + clamped + ' 100" d="M4 27 A24 24 0 0 1 52 27"/>'
            : '') +
          '</svg>'
        );
      }

      function windowEntries(group) {
        const out = [];
        if (group.fiveHour) out.push({ label: '5h', b: group.fiveHour });
        if (group.weekly) out.push({ label: '7d', b: group.weekly });
        return out;
      }

      function buildActiveHeaderHtml(group, modelLabel, isZh) {
        const entries = windowEntries(group);
        const minPct = entries.reduce((m, e) => Math.min(m, e.b.pct), 100);
        const modelShort = formatQuotaModelShort(modelLabel);
        return (
          '<div class="ag-quota-hd" data-level="' + classifyQuotaLevel(minPct) + '">' +
          '<span class="ag-quota-hd-dot"></span>' +
          '<span class="ag-quota-hd-name">' + escHtml(group.shortLabel) + '</span>' +
          '<span class="ag-quota-badge">' + (isZh ? '当前' : 'Active') + '</span>' +
          (modelShort ? '<span class="ag-quota-hd-model">' + escHtml(modelShort) + '</span>' : '') +
          '</div>'
        );
      }

      function buildActiveBodyHtml(group, style, isZh, nowMs) {
        const entries = windowEntries(group);
        if (style === 'rings' || style === 'gauge') {
          const tiles = entries
            .map((e) => {
              const lvl = classifyQuotaLevel(e.b.pct);
              const t = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
              if (style === 'rings') {
                return (
                  '<div class="ag-quota-tile" data-level="' + lvl + '">' +
                  buildRingSvgHtml(e.b.pct, lvl, 24) +
                  '<div class="ag-quota-tile-tv"><span class="ag-quota-tile-top">' +
                  wl(e.label) + '<b>' + e.b.pct + '%</b></span><em>' + escHtml(t) + '</em></div></div>'
                );
              }
              return (
                '<div class="ag-quota-tile ag-quota-gtile" data-level="' + lvl + '"><div class="ag-quota-gauge-dial">' +
                buildGaugeSvgHtml(e.b.pct, lvl) +
                '<b class="ag-quota-gauge-pct">' + e.b.pct + '%</b></div><div class="ag-quota-gmeta">' +
                wl(e.label) + '<em>' + escHtml(t) + '</em></div></div>'
              );
            })
            .join('');
          return '<div class="ag-quota-tiles">' + tiles + '</div>';
        }
        if (style === 'compact') {
          return entries
            .map((e) => {
              const lvl = classifyQuotaLevel(e.b.pct);
              const shortT = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
              return (
                '<div class="ag-quota-crow" data-level="' + lvl + '">' +
                wl(e.label) + buildCompactTicksHtml(e.b.pct, lvl) +
                '<b>' + e.b.pct + '%</b><em>' + escHtml(shortT) + '</em></div>'
              );
            })
            .join('');
        }
        const viz =
          style === 'bar'
            ? (p, l) => buildContinuousBarHtml(p, l, 'ag-quota-cbar-main')
            : style === 'dots'
              ? buildDotMatrixHtml
              : buildFiveSegBarHtml;
        return entries
          .map((e) => {
            const lvl = classifyQuotaLevel(e.b.pct);
            return (
              '<div class="ag-quota-row" data-level="' + lvl + '"><div class="ag-quota-head">' +
              wl(e.label) + '<b class="ag-quota-pct">' + e.b.pct + '<small>%</small></b>' +
              '<span class="ag-quota-time">' + escHtml(formatQuotaCountdownLabel(e.b, isZh, nowMs, false)) + '</span></div>' +
              viz(e.b.pct, lvl) + '</div>'
            );
          })
          .join('');
      }

      function buildOtherPoolHtml(group, style, isZh, nowMs) {
        const entries = windowEntries(group);
        const name = '<span class="ag-quota-o-name">' + escHtml(group.shortLabel) + '</span>';
        const idle = '<em>' + (isZh ? '未在使用' : 'Idle') + '</em>';
        if (style === 'rings') {
          const items = entries
            .map((e) => {
              const lvl = classifyQuotaLevel(e.b.pct);
              const t = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
              return (
                '<div class="ag-quota-o-rcol" data-level="' + lvl + '"><span class="ag-quota-o-ring">' +
                buildRingSvgHtml(e.b.pct, lvl, 18) +
                '</span><div class="ag-quota-o-rtv"><span class="ag-quota-oi">' +
                wl(e.label) + '<b>' + e.b.pct + '%</b></span><em class="ag-quota-o-time">' + escHtml(t) + '</em></div></div>'
              );
            })
            .join('');
          return '<div class="ag-quota-o" data-ostyle="rings"><div class="ag-quota-o-hd">' + name + idle + '</div><div class="ag-quota-o-grid">' + items + '</div></div>';
        }
        if (style === 'text') {
          const items = entries
            .map((e) => {
              const lvl = classifyQuotaLevel(e.b.pct);
              const tInline = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
              return (
                '<div class="ag-quota-o-tcol" data-level="' + lvl + '">' +
                wl(e.label) + '<b>' + e.b.pct + '%</b><em class="ag-quota-o-time">' + escHtml(tInline) + '</em></div>'
              );
            })
            .join('');
          return '<div class="ag-quota-o" data-ostyle="text"><div class="ag-quota-o-hd">' + name + idle + '</div><div class="ag-quota-o-grid">' + items + '</div></div>';
        }
        if (style === 'segments') {
          const items = entries
            .map((e) => {
              const lvl = classifyQuotaLevel(e.b.pct);
              const t = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
              return (
                '<div class="ag-quota-o-col" data-level="' + lvl + '"><span class="ag-quota-oi">' +
                wl(e.label) + buildMiniSegHtml(e.b.pct, lvl) + '<b>' + e.b.pct + '%</b></span><em class="ag-quota-o-time">' + escHtml(t) + '</em></div>'
              );
            })
            .join('');
          return '<div class="ag-quota-o" data-ostyle="segments"><div class="ag-quota-o-hd">' + name + idle + '</div><div class="ag-quota-o-grid">' + items + '</div></div>';
        }
        if (style === 'rows') {
          const rows = entries
            .map((e) => {
              const lvl = classifyQuotaLevel(e.b.pct);
              const t = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
              return (
                '<div class="ag-quota-orow" data-level="' + lvl + '">' +
                wl(e.label) + buildContinuousBarHtml(e.b.pct, lvl, 'ag-quota-mb') +
                '<b>' + e.b.pct + '%</b><em>' + escHtml(t) + '</em></div>'
              );
            })
            .join('');
          return '<div class="ag-quota-o" data-ostyle="rows"><div class="ag-quota-o-hd">' + name + idle + '</div>' + rows + '</div>';
        }
        const items = entries
          .map((e) => {
            const lvl = classifyQuotaLevel(e.b.pct);
            const t = formatQuotaCountdownLabel(e.b, isZh, nowMs, true);
            return (
              '<div class="ag-quota-o-col" data-level="' + lvl + '"><span class="ag-quota-oi">' +
              wl(e.label) + buildContinuousBarHtml(e.b.pct, lvl, 'ag-quota-mb') + '<b>' + e.b.pct + '%</b></span><em class="ag-quota-o-time">' + escHtml(t) + '</em></div>'
            );
          })
          .join('');
        return '<div class="ag-quota-o" data-ostyle="lines"><div class="ag-quota-o-hd">' + name + idle + '</div><div class="ag-quota-o-grid">' + items + '</div></div>';
      }

      function buildMainQuotaHtml(groups, activeIdx, style, oStyle, modelLabel, isZh, nowMs) {
        const activeGroup = groups[activeIdx];
        let html = buildActiveHeaderHtml(activeGroup, modelLabel, isZh);
        html += '<div class="ag-quota-body">' + buildActiveBodyHtml(activeGroup, style, isZh, nowMs) + '</div>';
        if (oStyle !== 'hidden') {
          let others = '';
          for (let i = 0; i < groups.length; i++) {
            if (i === activeIdx || (!groups[i].fiveHour && !groups[i].weekly)) continue;
            others += buildOtherPoolHtml(groups[i], oStyle, isZh, nowMs);
          }
          if (others) html += '<div class="ag-quota-sep"></div>' + others;
        }
        return html;
      }

      function renderQuota() {
        if (disposed) return;
        if (!lastGroups || lastGroups.length === 0) {
          cleanupQuotaDom();
          return;
        }
        const nowMs = Date.now();
        const isZh = isZhUi();
        const modelLabel = readCurrentModelLabel();
        lastModelLabel = modelLabel;
        const activeIdx = Math.max(0, matchActiveQuotaGroupIndex(lastGroups, modelLabel));
        if (!lastGroups[activeIdx]) {
          cleanupQuotaDom();
          return;
        }
        const el = ensureQuotaMount();
        if (!el) return;
        el.setAttribute('data-style', currentStyle);
        el.setAttribute('data-ostyle', otherStyle);
        el.setAttribute('title', isZh ? '点击立即刷新 5 小时与周配额' : 'Click to refresh 5h & weekly quota');
        const nextHtml = buildMainQuotaHtml(lastGroups, activeIdx, currentStyle, otherStyle, modelLabel, isZh, nowMs);
        if (el.__lastQuotaHtml !== nextHtml) {
          el.innerHTML = nextHtml;
          el.__lastQuotaHtml = nextHtml;
        }
      }

      function applyQuotaResponse(res, nowMs = Date.now()) {
        if (disposed) return false;
        const groups = parseQuotaSummary(res);
        lastFetchAt = nowMs;
        if (groups.length > 0) {
          lastGroups = groups;
          renderQuota();
          return true;
        }
        return false;
      }

      async function fetchQuota(force = false, opts = null) {
        if (disposed || document.hidden) return;
        const manual = Boolean(opts && opts.manual);
        const wantForce = Boolean(force);
        const nowBefore = Date.now();
        if (wantForce && !manual && lastForceFetchAt > 0 && nowBefore - lastForceFetchAt < FORCE_COOLDOWN_MS) {
          if (lastGroups && nowBefore - lastFetchAt < WAKE_CACHE_COOLDOWN_MS) return;
          return fetchQuota(false);
        }
        if (wantForce && manual && lastForceFetchAt > 0 && nowBefore - lastForceFetchAt < CLICK_FORCE_COOLDOWN_MS) {
          return;
        }
        if (fetchInFlight) {
          if (wantForce) {
            pendingForceRefresh = true;
            if (manual) pendingForceManual = true;
          }
          return;
        }
        const svc = findCloudCodeService();
        if (!svc) return;
        fetchInFlight = true;
        let shouldFollowUpForce = false;
        let fetchOk = false;
        try {
          internalFetchDepth++;
          let req;
          try {
            req = svc.retrieveUserQuotaSummary(wantForce);
          } finally {
            internalFetchDepth--;
          }
          const res = await req;
          if (disposed) return;
          fetchOk = true;
          const now = Date.now();
          if (wantForce) {
            lastForceFetchAt = now;
            hasDoneInitialForceRefresh = true;
          }
          applyQuotaResponse(res, now);
          if (!wantForce && !hasDoneInitialForceRefresh) {
            hasDoneInitialForceRefresh = true;
            shouldFollowUpForce = true;
          }
        } catch {
          cachedService = null;
          untapCloudCodeService();
        } finally {
          fetchInFlight = false;
        }
        if (!disposed && !document.hidden) {
          if (pendingForceRefresh) {
            const nextManual = pendingForceManual;
            pendingForceRefresh = false;
            pendingForceManual = false;
            void fetchQuota(true, nextManual ? { manual: true } : null);
          } else if (shouldFollowUpForce && fetchOk) {
            void fetchQuota(true);
          }
        }
      }

      function checkDomAndModel() {
        if (disposed || document.hidden) return;
        if (!lastGroups || lastGroups.length === 0) {
          if (!fetchInFlight && Date.now() - lastFetchAt >= 5000) {
            void fetchQuota(false);
          }
          return;
        }
        const mp = resolveMountPoint();
        const el = document.getElementById('ag-quota');
        const needsRemount = Boolean(
          mp &&
            mp.parent &&
            (!el || el.parentElement !== mp.parent || (mp.before ? el.nextElementSibling !== mp.before : mp.parent.lastElementChild !== el))
        );
        const curModel = readCurrentModelLabel();
        if (needsRemount || (curModel && curModel !== lastModelLabel)) {
          renderQuota();
        }
      }

      function scheduleObsCheck() {
        if (disposed || obsTimer) return;
        obsTimer = setTimeout(() => {
          obsTimer = null;
          checkDomAndModel();
        }, 250);
      }

      const observer =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver(() => {
              scheduleObsCheck();
            })
          : null;
      if (observer && document.body) {
        try {
          observer.observe(document.body, { childList: true, subtree: true });
        } catch {}
      }

      const onWake = () => {
        if (disposed || document.hidden) return;
        const now = Date.now();
        if (!lastGroups || hasExpiredQuotaBucket(lastGroups, now) || now - lastForceFetchAt >= FORCE_COOLDOWN_MS) {
          void fetchQuota(true);
        } else if (now - lastFetchAt >= WAKE_CACHE_COOLDOWN_MS) {
          void fetchQuota(false);
        } else {
          renderQuota();
        }
      };

      const onAccountSwitched = () => {
        if (disposed) return;
        lastForceFetchAt = 0;
        void fetchQuota(true);
      };

      const onDocClick = () => {
        if (disposed) return;
        if (clickCheckTimer) clearTimeout(clickCheckTimer);
        clickCheckTimer = setTimeout(() => {
          clickCheckTimer = null;
          checkDomAndModel();
        }, 120);
      };

      document.addEventListener('visibilitychange', onWake);
      window.addEventListener('focus', onWake);
      window.addEventListener('isdou:account-switched', onAccountSwitched);
      document.addEventListener('click', onDocClick, true);
      window.addEventListener('popstate', onDocClick);

      fetchTimer = setInterval(() => {
        if (disposed || document.hidden) return;
        const now = Date.now();
        const needForce =
          !lastGroups ||
          hasExpiredQuotaBucket(lastGroups, now) ||
          now - lastForceFetchAt >= FORCE_POLL_INTERVAL_MS;
        void fetchQuota(needForce);
      }, FETCH_INTERVAL_MS);

      tickTimer = setInterval(() => {
        if (disposed || document.hidden || !lastGroups || lastGroups.length === 0) return;
        renderQuota();
        const now = Date.now();
        if (hasExpiredQuotaBucket(lastGroups, now) && now - lastForceFetchAt >= FORCE_COOLDOWN_MS) {
          void fetchQuota(true);
        }
      }, TICK_INTERVAL_MS);

      window.__ag_set_quota_style = (nextStyle) => {
        if (disposed) return;
        const normalized = normalizeQuotaStyle(nextStyle);
        if (normalized !== currentStyle) {
          currentStyle = normalized;
          renderQuota();
        }
      };

      window.__ag_set_quota_other_style = (nextStyle) => {
        if (disposed) return;
        const normalized = normalizeQuotaOtherStyle(nextStyle);
        if (normalized !== otherStyle) {
          otherStyle = normalized;
          renderQuota();
        }
      };

      void fetchQuota(false);

      if (Array.isArray(window.__ag_cleanup_fns)) {
        window.__ag_cleanup_fns.push(() => {
          disposed = true;
          untapCloudCodeService();
          if (fetchTimer) clearInterval(fetchTimer);
          if (tickTimer) clearInterval(tickTimer);
          if (obsTimer) clearTimeout(obsTimer);
          if (clickCheckTimer) clearTimeout(clickCheckTimer);
          if (observer) {
            try { observer.disconnect(); } catch {}
          }
          document.removeEventListener('visibilitychange', onWake);
          window.removeEventListener('focus', onWake);
          window.removeEventListener('isdou:account-switched', onAccountSwitched);
          document.removeEventListener('click', onDocClick, true);
          window.removeEventListener('popstate', onDocClick);
          try {
            delete window.__ag_set_quota_style;
            delete window.__ag_set_quota_other_style;
          } catch {}
          cleanupQuotaDom();
        });
      }
    })();
  } else if (!IS_SWARM_PLUGIN_FRAME) {
    try {
      const stale = document.getElementById('ag-quota');
      if (stale) stale.remove();
    } catch {}
  }
