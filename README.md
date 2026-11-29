# Antigravity Pro Theme

**融合两大开源社区精华的一站式 Google Antigravity 增强主题套件**：
将 **Linear 极简卡片工作台**、**Codex 纯净双色阶预设**、**左侧栏常驻 5 小时（5h）+ 周用量（7d）实时配额卡片** 与 **零代码可视化主题设置面板** 合二为一，并完整保留中文界面本地化、SkillDex 技能图鉴、Worktree 清理、对话开分支、内联思考强度切换、拖拽直开项目与多账号续跑等全部效率增强功能。

> 基于本地 Chrome DevTools Protocol（CDP）守护进程热注入，**不修改已签名的 `.app` 主程序二进制**，随时支持 `uninstall` 一键无损还原。
> 环境要求：Node.js `>= 22.13.0` · 开源协议：[MIT License](LICENSE)

---

## 核心亮点一览

### 1. 左侧栏常驻 5 小时（`5h`）与周用量（`7d`）实时配额卡片
- 直接固定在左侧栏底部工具栏正上方，一眼看清当前模型池的 **`5h` 剩余配额**、**`7d` 周剩余配额** 与**精准重置倒计时**，下方紧凑展示其余模型池余量。
- 内置 **6 种主配额样式**（五段条 / 连续条 / 双圆环 / 仪表盘 / 点阵 / 紧凑行）与 **6 种其余模型池样式**（细线 / 纯文字 / 迷你段 / 小圆环 / 单行 / 隐藏）。
- 点击卡片立即强制刷新；切换模型、切换账号或到期重置时自动同步。

### 2. 客户端内置可视化主题设置面板（`⌥⇧T`）
- 告别手改 JSON！点击左侧栏底栏 **滑块图标** 或按 **`Option + Shift + T`**（Windows/Linux 为 `Alt + Shift + T`），立即呼出内置可视化设置弹窗：
  - **视觉风格实时切换**：在 **Linear 极简风**（靛蓝点缀 + 精密 6px 圆角）与 **Codex 纯净风**（纯白/炭灰墨水高对比 + 柔和圆角）间 0ms 无感切换，自动匹配系统浅色/深色模式。
  - **配额条样式实时预览**：点选 6 种主样式与 6 种其他池样式，左侧栏即时刷新并自动持久化。
  - **对话字号调节**：`默认 / 13px / 14px / 15px / 16px / 17px` 一键切换。
  - **全模块可视化开关**：中文翻译、会话遥测、提示词预测、SkillDex、Worktree 清理、对话开分支、多账号切号等均可界面一键开关。

### 3. 全套原生效率增强工作流
- **SkillDex 技能图鉴与省额度体检（`⌘⇧K`）**：画廊式浏览技能、真实调用频次统计、常驻 Rules Token 体检、一键安全归档与插件开关。
- **Worktree Cleaner 可视化清理工作台（`⌥⇧W`）**：跨工具扫描遗留 Git Worktree、实时 Diff 预览、构建缓存瘦身与安全移入废纸篓。
- **对话开分支（Conversation Fork）**：在任意历史 AI 回复节点开出新分支，支持三代血缘家族导航条与双栏对比。
- **极简卡片侧边栏与项目管理**：自定义项目 APP 图标（上传自动压缩为 96×96 WebP）、本地隐藏项目与一键恢复、Finder 拖拽文件夹直开项目。
- **输入栏响应式重构**：内嵌思考强度切换（`低 / 中 / 高 / 极高`）、精简模型名、Tab 预测下一句、底部会话遥测胶囊、原生 OAuth 一键切号与配额恢复自动续跑条。
- **中文界面本地化 & 轻量级扩展机制**：内置完整中文词典（代码/用户输入严格隔离），支持 `user/extensions/<ext-id>/` 热加载自定义扩展。

---

## 一分钟快速安装

### 方式一：下载 Release 压缩包（最推荐，小白零门槛）

1. 前往 [Releases 页面](https://github.com/abner15626613388-oss/antigravity-pro-theme/releases/latest) 下载 `antigravity-pro-theme-v*.zip` 并解压。
2. 在解压后的目录打开终端，执行：

```bash
node install.mjs install --auto-update
```

### 方式二：Git 克隆安装

```bash
git clone https://github.com/abner15626613388-oss/antigravity-pro-theme.git
cd antigravity-pro-theme
node install.mjs install
```

> 安装器会自动清理旧版 `codex-theme` / `isdou-theme` 后台守护进程，注册 `antigravity-pro-theme` 守护服务并实时注入当前已打开的 Antigravity 窗口。

---

## 快捷键速查

| 快捷键（macOS / Win·Linux） | 功能 |
| :--- | :--- |
| `⌥⇧T` / `Alt+Shift+T` | 打开 **Antigravity Pro 可视化主题设置面板** |
| `⌘⇧K` / `Ctrl+Shift+K` | 打开 **SkillDex 技能图鉴与省额度体检** |
| `⌥⇧W` / `Alt+Shift+W` | 打开 **Worktree Cleaner 清理工作台** |
| `Tab` / `→` | 采纳输入框灰色预测提示词 |
| 点击左侧栏 5h/7d 配额卡片 | 立即强制刷新最新配额 |

---

## 常用维护命令

```bash
# 诊断运行状态与核心完整性
node --disable-warning=ExperimentalWarning ~/.gemini/antigravity/pro-theme/install.mjs doctor

# 检查并一键原地升级（自动保留个人配置与扩展）
node ~/.gemini/antigravity/pro-theme/install.mjs update --upgrade

# 遇到客户端更新需重新拉起 CDP 时执行
node ~/.gemini/antigravity/pro-theme/install.mjs relaunch

# 彻底卸载并无损还原
node ~/.gemini/antigravity/pro-theme/install.mjs uninstall
```

### 按需裁剪安装（可选）

```bash
# 指定默认视觉风格安装（linear-light | linear-dark | codex-light | codex-dark）
node install.mjs install --preset codex-light

# 仅安装主题 + 配额 + 设置面板
node install.mjs install --only theme
```

---

## 安全与合规说明

1. **纯本地运行**：守护进程仅连接本机 `127.0.0.1` CDP 调试端口；唯一的外部网络请求仅用于可选的 GitHub Release 检查更新（默认关闭 `autoUpdate: false`），且强制校验 SHA-256 摘要与字节长度。
2. **绝不接触凭据**：不读取系统 Keychain、`~/.ssh`、Cookie 或任何 OAuth Token；多账号切换模块仅调起客户端原生 OAuth 流程。
3. **非官方开源项目**：本项目与 Google / Google DeepMind / Antigravity 官方无隶属关系，按 MIT 协议以“现状”（AS IS）提供。

---

## 开源致谢与协议

本项目基于以下优秀 MIT 开源项目整合重制，向所有原作者与社区贡献者致谢：

- [**isdou/antigravity-isdou-theme**](https://github.com/isdou/antigravity-isdou-theme) — Linear 极简卡片侧边栏、SkillDex、Worktree Cleaner、对话开分支、输入栏重构、多账号切号与扩展框架
- [**nkjDSLcvanv/antigravity-codex-theme**](https://github.com/nkjDSLcvanv/antigravity-codex-theme) — 左侧栏 5 小时（5h）与周（7d）双窗口配额卡片（6 种样式）、Codex 视觉设计灵感与 CDP 遥测体系
- [**Anarcadia/chuanban-antigravity-theme-patch**](https://github.com/Anarcadia/chuanban-antigravity-theme-patch) — 底层非侵入式 CDP 热重载注入架构

本项目遵循 [MIT License](LICENSE) 开源。
