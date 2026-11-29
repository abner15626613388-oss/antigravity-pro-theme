/**
 * Part 75: 内置可视化主题外观与模块设置工作台（⌥⇧T / 侧栏底栏调色盘按钮）
 *
 * - 零 JSON 手改：一键切换 Linear 极简 / Codex 纯净 双视觉预设
 * - 一键实时预览并持久化左侧栏 5h/7d 配额样式（6 种主样式 + 6 种其余池样式）
 * - 一键调整对话正文字号与各功能模块开关，通过 __agProConfigRequest 原子落盘并热重载
 */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.proSettings !== false) {
    (function initProSettingsModal() {
      const BACKDROP_ID = 'isdou-pro-settings-backdrop';
      const MODAL_ID = 'isdou-pro-settings-modal';
      const TOOL_ID = 'pro-settings';

      const PALETTE_SVG =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<line x1="4" x2="4" y1="21" y2="14"></line><line x1="4" x2="4" y1="10" y2="3"></line>' +
        '<line x1="12" x2="12" y1="21" y2="12"></line><line x1="12" x2="12" y1="8" y2="3"></line>' +
        '<line x1="20" x2="20" y1="21" y2="16"></line><line x1="20" x2="20" y1="12" y2="3"></line>' +
        '<line x1="2" x2="6" y1="14" y2="14"></line><line x1="10" x2="14" y1="8" y2="8"></line>' +
        '<line x1="18" x2="22" y1="16" y2="16"></line></svg>';

      const QUOTA_STYLES = [
        { id: 'segments', label: '五段条' },
        { id: 'bar', label: '连续条' },
        { id: 'rings', label: '双圆环' },
        { id: 'gauge', label: '仪表盘' },
        { id: 'dots', label: '点阵' },
        { id: 'compact', label: '紧凑行' }
      ];

      const QUOTA_OTHER_STYLES = [
        { id: 'lines', label: '细线' },
        { id: 'text', label: '纯文字' },
        { id: 'segments', label: '迷你段' },
        { id: 'rings', label: '小圆环' },
        { id: 'rows', label: '单行' },
        { id: 'hidden', label: '隐藏' }
      ];

      const FONT_SIZES = [
        { id: '', label: '默认' },
        { id: '13px', label: '13px' },
        { id: '14px', label: '14px' },
        { id: '15px', label: '15px' },
        { id: '16px', label: '16px' },
        { id: '17px', label: '17px' }
      ];

      const MODULE_ITEMS = [
        { key: 'i18n', name: '中文界面本地化', desc: '全界面中文翻译引擎' },
        { key: 'metrics', name: '实时会话遥测', desc: '速率、上下文与缓存统计' },
        { key: 'promptSuggestions', name: '提示词预测补全', desc: 'Tab / → 采纳下一句建议' },
        { key: 'skillDex', name: 'SkillDex 技能图鉴', desc: '⌘⇧K 技能画廊与体检' },
        { key: 'worktreeCleaner', name: 'Worktree 清理', desc: '⌥⇧W 可视化清理缓存' },
        { key: 'conversationFork', name: '对话开分支', desc: '历史节点分叉与家族树' },
        { key: 'projectHider', name: '侧栏项目隐藏', desc: '本地隐藏项目一键恢复' },
        { key: 'folderDrop', name: '拖文件夹直开', desc: 'Finder 拖入直接开项目' },
        { key: 'accountSwitcher', name: '多账号快捷切换', desc: '复用原生 OAuth 切号' },
        { key: 'quotaResume', name: '配额恢复续跑条', desc: '切号或恢复后自动续跑' },
        { key: 'composerQuotaBadge', name: '输入框额度徽章', desc: '在输入框底部额外显示额度环' },
        { key: '__autoUpdate', name: '自动检查更新', desc: '每 6 小时静默检测新版' }
      ];

      let disposed = false;
      let isOpen = false;
      let reqSeq = 1;
      let statusText = '';
      let statusTimer = 0;
      const pendingReqs = new Map();

      let state = {
        preset: String(boot.preset || 'linear-light'),
        quotaStyle: String(boot.quotaStyle || boot.userConfig?.quotaStyle || 'segments'),
        quotaOtherStyle: String(boot.quotaOtherStyle || boot.userConfig?.quotaOtherStyle || 'lines'),
        autoUpdate: Boolean(boot.userConfig?.autoUpdate),
        chatFontSize: String(boot.themeVars?.['--ag-chat-font-size'] || ''),
        modules: Object.assign({}, MODULES)
      };

      function escHtml(s) {
        return String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      window.__ag_on_pro_config_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callConfigDaemon(payload, timeoutMs = 10000) {
        return new Promise((resolve) => {
          if (typeof window.__agProConfigRequest !== 'function') {
            resolve({ ok: false, error: '配置桥暂未就绪' });
            return;
          }
          const reqId = `pcfg_${Date.now()}_${reqSeq++}`;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false, error: '保存超时' });
            }
          }, timeoutMs);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agProConfigRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '发送请求失败' });
          }
        });
      }

      function applyServerConfig(cfg) {
        if (!cfg || typeof cfg !== 'object') return;
        if (typeof cfg.preset === 'string') state.preset = cfg.preset;
        if (typeof cfg.quotaStyle === 'string') state.quotaStyle = cfg.quotaStyle;
        if (typeof cfg.quotaOtherStyle === 'string') state.quotaOtherStyle = cfg.quotaOtherStyle;
        if (typeof cfg.autoUpdate === 'boolean') state.autoUpdate = cfg.autoUpdate;
        state.chatFontSize = String(cfg.themeVars?.['--ag-chat-font-size'] || '');
        if (cfg.modules && typeof cfg.modules === 'object') {
          state.modules = Object.assign({}, state.modules, cfg.modules);
        }
      }

      function setStatus(msg, clearAfterMs = 2200) {
        statusText = msg;
        const el = document.querySelector(`#${MODAL_ID} .ps-status`);
        if (el) el.textContent = msg;
        if (statusTimer) clearTimeout(statusTimer);
        if (clearAfterMs > 0 && msg) {
          statusTimer = setTimeout(() => {
            statusText = '';
            const cur = document.querySelector(`#${MODAL_ID} .ps-status`);
            if (cur) cur.textContent = '';
          }, clearAfterMs);
        }
      }

      function currentFamily() {
        return state.preset.startsWith('codex-') ? 'codex' : 'linear';
      }

      function currentMode() {
        return document.documentElement.getAttribute('data-ag-theme-mode') === 'dark' ? 'dark' : 'light';
      }

      async function savePatch(patch, previewMsg = '已保存并实时生效') {
        setStatus('正在保存…', 0);
        const res = await callConfigDaemon({ action: 'update', patch });
        if (disposed) return;
        if (res && res.ok) {
          applyServerConfig(res.config);
          renderModal();
          setStatus(previewMsg, 2200);
        } else {
          setStatus(res?.error || '保存失败', 3000);
        }
      }

      function renderModal() {
        const modal = document.getElementById(MODAL_ID);
        if (!modal) return;
        const family = currentFamily();
        const ver = boot.programVersion ? `v${boot.programVersion}` : 'v1.0.0';
        const quotaOn = state.modules.quotaSidebar !== false;

        const quotaStyleBtns = QUOTA_STYLES.map(
          (item) =>
            `<button type="button" class="ps-pill-btn${state.quotaStyle === item.id ? ' is-active' : ''}" data-ps-qstyle="${item.id}">${escHtml(item.label)}</button>`
        ).join('');

        const otherStyleBtns = QUOTA_OTHER_STYLES.map(
          (item) =>
            `<button type="button" class="ps-pill-btn${state.quotaOtherStyle === item.id ? ' is-active' : ''}" data-ps-ostyle="${item.id}">${escHtml(item.label)}</button>`
        ).join('');

        const fontSizeBtns = FONT_SIZES.map(
          (item) =>
            `<button type="button" class="ps-pill-btn${state.chatFontSize === item.id ? ' is-active' : ''}" data-ps-fontsize="${escHtml(item.id)}">${escHtml(item.label)}</button>`
        ).join('');

        const modItemsHtml = MODULE_ITEMS.map((m) => {
          const on =
            m.key === '__autoUpdate'
              ? Boolean(state.autoUpdate)
              : m.key === 'composerQuotaBadge'
                ? state.modules[m.key] === true
                : state.modules[m.key] !== false;
          return (
            `<button type="button" class="ps-mod-item" data-ps-mod="${m.key}" aria-pressed="${on ? 'true' : 'false'}">` +
            `<span class="ps-mod-text"><span class="ps-mod-name">${escHtml(m.name)}</span><span class="ps-mod-desc">${escHtml(m.desc)}</span></span>` +
            `<span class="ps-switch${on ? ' is-on' : ''}" aria-hidden="true"></span>` +
            `</button>`
          );
        }).join('');

        modal.innerHTML =
          `<div class="ps-header">` +
          `  <span class="ps-logo">${PALETTE_SVG}</span>` +
          `  <div class="ps-title-wrap">` +
          `    <div class="ps-title-row"><h2 class="ps-title">Antigravity Pro 主题设置</h2><span class="ps-ver">${escHtml(ver)}</span></div>` +
          `    <p class="ps-subtitle">Linear + Codex 双风格预设 · 左侧栏 5h/周配额 · 免改配置一键热重载</p>` +
          `  </div>` +
          `  <button type="button" class="ps-close" data-ps-action="close" aria-label="关闭">` +
          `    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>` +
          `  </button>` +
          `</div>` +
          `<div class="ps-body">` +
          `  <section class="ps-section">` +
          `    <div class="ps-sec-head">` +
          `      <span class="ps-sec-title">视觉风格预设（自动跟随客户端昼夜模式）</span>` +
          `      <button type="button" class="ps-link-btn" data-ps-action="native-settings">原生明暗设置 ↗</button>` +
          `    </div>` +
          `    <div class="ps-preset-grid">` +
          `      <button type="button" class="ps-preset-card${family === 'linear' ? ' is-active' : ''}" data-ps-family="linear">` +
          `        <div class="ps-swatch-pair">` +
          `          <span class="ps-swatch"><span class="ps-swatch-side" style="background:#FAFAFA"></span><span class="ps-swatch-main" style="background:#FFFFFF"><span class="ps-swatch-dot" style="background:#5E6AD2"></span></span></span>` +
          `          <span class="ps-swatch"><span class="ps-swatch-side" style="background:#0B0B0D"></span><span class="ps-swatch-main" style="background:#0E0E11"><span class="ps-swatch-dot" style="background:#5E6AD2"></span></span></span>` +
          `        </div>` +
          `        <div class="ps-preset-meta">` +
          `          <span class="ps-preset-name">Linear 极简风${family === 'linear' ? '<span class="ps-check-pill">使用中</span>' : ''}</span>` +
          `          <span class="ps-preset-desc">靛蓝强调色 · 精密 6px 圆角 · Zinc 卡片侧栏</span>` +
          `        </div>` +
          `      </button>` +
          `      <button type="button" class="ps-preset-card${family === 'codex' ? ' is-active' : ''}" data-ps-family="codex">` +
          `        <div class="ps-swatch-pair">` +
          `          <span class="ps-swatch"><span class="ps-swatch-side" style="background:#F7F7F8"></span><span class="ps-swatch-main" style="background:#FFFFFF"><span class="ps-swatch-dot" style="background:#18181B"></span></span></span>` +
          `          <span class="ps-swatch"><span class="ps-swatch-side" style="background:#121215"></span><span class="ps-swatch-main" style="background:#17171A"><span class="ps-swatch-dot" style="background:#ECECEF"></span></span></span>` +
          `        </div>` +
          `        <div class="ps-preset-meta">` +
          `          <span class="ps-preset-name">Codex 纯净风${family === 'codex' ? '<span class="ps-check-pill">使用中</span>' : ''}</span>` +
          `          <span class="ps-preset-desc">纯白/炭灰墨水高对比 · 柔和圆角 · 极简克制</span>` +
          `        </div>` +
          `      </button>` +
          `    </div>` +
          `  </section>` +
          `  <section class="ps-section">` +
          `    <div class="ps-sec-head">` +
          `      <span class="ps-sec-title">左侧栏 5h 与周配额卡片</span>` +
          `      <button type="button" class="ps-link-btn" data-ps-mod="quotaSidebar" style="display:inline-flex;align-items:center;gap:6px;color:var(--isdou-fg-secondary)">` +
          `        <span>${quotaOn ? '已开启' : '已关闭'}</span><span class="ps-switch${quotaOn ? ' is-on' : ''}"></span>` +
          `      </button>` +
          `    </div>` +
          `    <div class="ps-quota-controls${quotaOn ? '' : ' is-disabled'}" style="display:flex;flex-direction:column;gap:8px">` +
          `      <span class="ps-sub-label">当前模型池样式</span>` +
          `      <div class="ps-pill-grid">${quotaStyleBtns}</div>` +
          `      <span class="ps-sub-label">其余模型池样式</span>` +
          `      <div class="ps-pill-grid">${otherStyleBtns}</div>` +
          `    </div>` +
          `  </section>` +
          `  <section class="ps-section">` +
          `    <div class="ps-sec-head"><span class="ps-sec-title">对话正文字号</span><span class="ps-sec-hint">即时调整聊天区阅读字号</span></div>` +
          `    <div class="ps-pill-grid">${fontSizeBtns}</div>` +
          `  </section>` +
          `  <section class="ps-section">` +
          `    <div class="ps-sec-head"><span class="ps-sec-title">功能模块开关</span><span class="ps-sec-hint">修改后自动热重载</span></div>` +
          `    <div class="ps-mod-grid">${modItemsHtml}</div>` +
          `  </section>` +
          `</div>` +
          `<div class="ps-footer">` +
          `  <div class="ps-foot-left">` +
          `    <button type="button" class="ps-btn" data-ps-action="reset">恢复默认</button>` +
          `    <span class="ps-status">${escHtml(statusText)}</span>` +
          `  </div>` +
          `  <div class="ps-foot-right">` +
          `    <span class="ps-sec-hint">⌥⇧T</span>` +
          `    <button type="button" class="ps-btn ps-btn-primary" data-ps-action="close">完成</button>` +
          `  </div>` +
          `</div>`;
      }

      function ensureModalDom() {
        let backdrop = document.getElementById(BACKDROP_ID);
        if (!backdrop) {
          backdrop = document.createElement('div');
          backdrop.id = BACKDROP_ID;
          backdrop.setAttribute('data-ag-i18n-exclude', 'true');
          backdrop.hidden = true;
          const modal = document.createElement('div');
          modal.id = MODAL_ID;
          modal.setAttribute('role', 'dialog');
          modal.setAttribute('aria-modal', 'true');
          modal.setAttribute('aria-label', 'Antigravity Pro 主题设置');
          backdrop.appendChild(modal);
          backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal();
          });
          modal.addEventListener('click', onModalClick);
          document.body.appendChild(backdrop);
        }
        return backdrop;
      }

      function onModalClick(e) {
        const target = e.target.closest('button');
        if (!target) return;

        const action = target.getAttribute('data-ps-action');
        if (action === 'close') {
          closeModal();
          return;
        }
        if (action === 'native-settings') {
          closeModal();
          document.querySelector('[data-testid="settings-button"]')?.click();
          return;
        }
        if (action === 'reset') {
          setStatus('正在恢复默认…', 0);
          void callConfigDaemon({ action: 'reset' }).then((res) => {
            if (disposed) return;
            if (res && res.ok) {
              applyServerConfig(res.config);
              if (typeof window.__ag_set_style_family === 'function') window.__ag_set_style_family('linear');
              if (typeof window.__ag_set_quota_style === 'function') window.__ag_set_quota_style('segments');
              if (typeof window.__ag_set_quota_other_style === 'function') window.__ag_set_quota_other_style('lines');
              renderModal();
              setStatus('已恢复默认配置', 2500);
            } else {
              setStatus(res?.error || '重置失败', 3000);
            }
          });
          return;
        }

        const family = target.getAttribute('data-ps-family');
        if (family === 'linear' || family === 'codex') {
          const nextPreset = `${family}-${currentMode()}`;
          state.preset = nextPreset;
          if (typeof window.__ag_set_style_family === 'function') {
            window.__ag_set_style_family(family);
          }
          renderModal();
          void savePatch({ preset: nextPreset }, `已切换为 ${family === 'codex' ? 'Codex 纯净风' : 'Linear 极简风'}`);
          return;
        }

        const qStyle = target.getAttribute('data-ps-qstyle');
        if (qStyle) {
          state.quotaStyle = qStyle;
          if (typeof window.__ag_set_quota_style === 'function') {
            window.__ag_set_quota_style(qStyle);
          }
          renderModal();
          void savePatch({ quotaStyle: qStyle }, '已切换配额主样式');
          return;
        }

        const oStyle = target.getAttribute('data-ps-ostyle');
        if (oStyle) {
          state.quotaOtherStyle = oStyle;
          if (typeof window.__ag_set_quota_other_style === 'function') {
            window.__ag_set_quota_other_style(oStyle);
          }
          renderModal();
          void savePatch({ quotaOtherStyle: oStyle }, '已切换其余模型池样式');
          return;
        }

        if (target.hasAttribute('data-ps-fontsize')) {
          const sz = target.getAttribute('data-ps-fontsize') || '';
          state.chatFontSize = sz;
          renderModal();
          void savePatch({ chatFontSize: sz }, sz ? `字号已设为 ${sz}` : '字号已恢复默认');
          return;
        }

        const modKey = target.getAttribute('data-ps-mod');
        if (modKey) {
          if (modKey === '__autoUpdate') {
            const nextVal = !state.autoUpdate;
            state.autoUpdate = nextVal;
            renderModal();
            void savePatch({ autoUpdate: nextVal }, nextVal ? '已开启自动检查更新' : '已关闭自动检查更新');
          } else {
            const curVal = modKey === 'composerQuotaBadge' ? state.modules[modKey] === true : state.modules[modKey] !== false;
            const nextVal = !curVal;
            state.modules[modKey] = nextVal;
            renderModal();
            void savePatch({ modules: { [modKey]: nextVal } }, '模块设置已保存，正在热重载…');
          }
        }
      }

      async function openModal() {
        if (disposed) return;
        const backdrop = ensureModalDom();
        isOpen = true;
        backdrop.hidden = false;
        renderModal();
        const res = await callConfigDaemon({ action: 'get' });
        if (!disposed && isOpen && res && res.ok && res.config) {
          applyServerConfig(res.config);
          renderModal();
        }
      }

      function closeModal() {
        isOpen = false;
        const backdrop = document.getElementById(BACKDROP_ID);
        if (backdrop) backdrop.hidden = true;
      }

      function toggleModal() {
        if (isOpen) closeModal();
        else void openModal();
      }

      const onKeyDown = (e) => {
        if (disposed) return;
        if (isOpen && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeModal();
          return;
        }
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && (e.code === 'KeyT' || String(e.key).toLowerCase() === 't')) {
          e.preventDefault();
          e.stopPropagation();
          toggleModal();
        }
      };

      document.addEventListener('keydown', onKeyDown, true);

      function registerSidebarButton() {
        if (window.__isdouSidebarTools && typeof window.__isdouSidebarTools.register === 'function') {
          window.__isdouSidebarTools.register({
            id: TOOL_ID,
            title: 'Antigravity Pro 主题设置 (⌥⇧T)',
            svg: PALETTE_SVG,
            order: 15,
            onClick: () => toggleModal()
          });
          return true;
        }
        return false;
      }

      let regTimer = 0;
      if (!registerSidebarButton()) {
        let attempts = 0;
        regTimer = setInterval(() => {
          attempts++;
          if (disposed || registerSidebarButton() || attempts >= 20) {
            clearInterval(regTimer);
            regTimer = 0;
          }
        }, 300);
      }

      window.__agProSettings = {
        open: () => void openModal(),
        close: closeModal,
        toggle: toggleModal
      };

      if (Array.isArray(window.__ag_cleanup_fns)) {
        window.__ag_cleanup_fns.push(() => {
          disposed = true;
          if (regTimer) clearInterval(regTimer);
          if (statusTimer) clearTimeout(statusTimer);
          document.removeEventListener('keydown', onKeyDown, true);
          pendingReqs.clear();
          try {
            window.__isdouSidebarTools?.unregister?.(TOOL_ID);
          } catch {}
          try {
            delete window.__agProSettings;
            delete window.__ag_on_pro_config_response;
          } catch {}
          const bd = document.getElementById(BACKDROP_ID);
          if (bd) bd.remove();
        });
      }
    })();
  } else if (!IS_SWARM_PLUGIN_FRAME) {
    try {
      const stale = document.getElementById('isdou-pro-settings-backdrop');
      if (stale) stale.remove();
    } catch {}
  }
