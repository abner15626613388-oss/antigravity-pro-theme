# Antigravity Pro Theme 发行包

面向 **Google Antigravity** 的一站式增强主题套件：融合 **Linear 极简 + Codex 纯净双风格预设**、**左侧栏 5h/周（7d）实时配额卡片（6 种样式）**、**内置可视化主题设置面板（`⌥⇧T`）**、中文界面本地化、SkillDex、Worktree 清理、对话开分支与全套工作流增强。

> 环境要求：Node.js `>= 22.13.0`

## 安装

在此压缩包解压后的目录打开终端运行：

```bash
node install.mjs install --auto-update
```

安装完成后，在 Antigravity 左侧栏底部点击 **滑块图标**（或按 `⌥⇧T` / `Alt+Shift+T`）即可在界面内直接切换 Linear / Codex 风格、6 种左侧栏 5h/周配额条样式及所有模块开关，无需手动编辑配置文件。

## 常用命令

```bash
node install.mjs update --check     # 检查新版本
node install.mjs update --upgrade   # 一键原地升级（保留个人配置）
node install.mjs doctor             # 诊断注入与完整性状态
node install.mjs uninstall          # 完整卸载还原
```

开源主页与致谢：https://github.com/abner15626613388-oss/antigravity-pro-theme（MIT License）
