<div align="center">

<img src="docs/assets/hero-banner-zh.svg" alt="叙界记忆 — 基于 hippo-proxy 的 DeepSeek Harness 本地长期记忆插件" width="100%" />

<br />

# 叙界记忆（dsh-plugin-xujie-memory）

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](LICENSE)

**简体中文** · [English](README.en.md) · [详细指南](docs/guide-zh.md) · [完整手册](docs/manual-zh.md) · [上游内核 hippo-proxy](https://github.com/Shoren-Syi/hippo-proxy)

</div>

---

**叙界记忆** 是 [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy) 面向 **DeepSeek Harness (DSH)** 的官方原生插件：负责宿主事件监听、同步系统提示词注入、侧栏三维星图看板挂载与可选 QQ 桥接。记忆存储、检索与遗忘曲线由上游 **`hippo-proxy`** 单一主仓提供，不再在本仓重复维护内核或大体积二进制运行时。

## 核心能力

- **原文锚定与零向量库**：单文件 SQLite WAL + FTS5 BM25，200 轮长对话 100% 召回、节省约 83% Token（实测详见 [`hippo-proxy` 基准](https://github.com/Shoren-Syi/hippo-proxy/blob/main/docs/benchmarks-zh.md)）。
- **前缀缓存友好装配**：`A:人设 → B:人物卡 → C:钉住/事实 → D:记忆 → E:动态 → 时间锚`，同步缓存注入不拖慢首字回复。
- **侧栏三维记忆星图**：内置 `/api/hippo.board`，按持久、重点标注、遗忘池与存疑星环分层呈现。
- **零成本本地心跳**：60 秒本地维护与每日 `VACUUM INTO` 热备份，挂机 24 小时 0 次模型调用。

## 快速安装

1. 安装插件依赖与上游内核 `hippo-proxy`：

```bash
pip install -e .
```

或运行 Windows 辅助脚本拉取上游内核 / GitHub Release 便携运行时：

```powershell
pwsh -File scripts/install-runtime.ps1
```

2. 在 DSH 中启用本插件，并在配置或凭据中填入 `DEEPSEEK_API_KEY`（未配置时仍会保留对话原文兜底）。

## 文档与相关链接

- **[详细使用指南](docs/guide-zh.md)** — 功能介绍、实测指标、运行环境与常见问题。
- **[完整用户手册](docs/manual-zh.md)** — 完整配置项、备份与迁移说明。
- **[版本记录与安全策略](CHANGELOG.md)** · **[发布说明](RELEASE.md)** · **[安全政策](SECURITY.md)**
- **非 DSH 用户**：请直接使用独立内核 [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy)（支持 OpenAI 代理与 Claude Code / Cursor MCP）。

## 许可

基于 [MIT](LICENSE) 协议开源。
