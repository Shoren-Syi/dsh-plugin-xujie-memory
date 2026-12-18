<div align="center">

<img src="docs/assets/hero-banner-zh.svg" alt="叙界记忆 — 让记忆自然涌现，让 AI 的长度不止于上下文" width="100%" />

<br />

# 叙界记忆（dsh-plugin-xujie-memory）

**让记忆自然涌现，让 AI 的长度不止于上下文 ✨**

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![Platform](https://img.shields.io/badge/Windows-x64%20%7C%20macOS%20%7C%20Linux-f9a8d4?style=flat-square)](#-60-秒接它回家)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](LICENSE)

**简体中文** · [English](README.en.md) · [详细指南](docs/guide-zh.md) · [完整手册](docs/manual-zh.md) · [上游内核 `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)

</div>

<br />

> *上下文窗口总有尽头，但认真聊过的夜、随口提过的喜欢与约定，不该随着滚动条滑过就消失。*
> 本插件基于 [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy) 单一主仓内核，为 **DeepSeek Harness (DSH)** 提供侧栏三维记忆星图、宿主监听与同步提示词注入。

---

## 🌌 推开侧栏，看见一座会呼吸的记忆星海

<div align="center">
  <img src="docs/memory-board.gif" alt="叙界记忆看板：三层记忆场与节点关联动态演示" width="100%" />
  <p><sub>DSH 侧栏实机画面 · 每一颗微光星点都是一段真实发生过的回忆，随着对话自然生长、连线、呼吸</sub></p>
</div>

<details>
<summary>📸 展开高清星图定格（全景星海 · 点开一段回忆 · 翻阅记忆列表）</summary>

<br />

| 全景星海 · 三层记忆与外圈星环 | 点开星点 · 看回当时的原话与关联 |
| :---: | :---: |
| ![全图视角](docs/memory-dashboard.png) | ![节点详情面板](docs/board-detail.png) |

| 翻阅时间线 · 按权重与关键词找回瞬间 |
| :---: |
| ![事件检索列表](docs/board-list.png) |

</details>

<br />

<div align="center">
  <img src="docs/assets/metrics-strip-zh.svg" alt="叙界记忆实测表现：200轮100%记住、省83.1% Token、峰值59MB内存、24h挂机0次偷跑调用" width="100%" />
</div>

---

## ✨ 为什么这样设计

<table>
<tr>
<td width="50%" valign="top">

**🫧 原文锚定 · 零向量库**
基于 `hippo-proxy` 单文件 SQLite WAL + FTS5 BM25，每条记忆强绑定对话原文；200 轮实测 **100% 召回**、节省 **83.1% Token**。

</td>
<td width="50%" valign="top">

**🌙 艾宾浩斯遗忘 · 冷层穿透**
日常琐事随 `hot → warm → cold` 自然沉淀，显式追问（*“以前 / 当时”*）可穿透冷层精准唤回；遗忘 ≠ 删除。

</td>
</tr>
<tr>
<td width="50%" valign="top">

**⚡ 前缀缓存友好 · 首字零卡顿**
`A:人设 → B:人物卡 → C:珍藏/事实 → D:记忆 → E:动态 → 锚点` 稳定装配，配合同步宿主缓存，保住约 **72%** KV 前缀缓存。

</td>
<td width="50%" valign="top">

**🏡 纯本地心跳 · 挂机零偷跑**
60 秒本地维护与每日 `VACUUM INTO` 热备份，24 小时挂机 **0 次**额外模型调用；故障自动降级，绝不打断对话。

</td>
</tr>
</table>

<div align="center">
  <img src="docs/assets/architecture-zh.svg" alt="一段记忆如何自然涌现：从倾听对话到三维星海的完整链路" width="100%" />
</div>

---

## 🚀 60 秒接它回家

1. **安装插件与上游 `hippo-proxy` 内核**（不再在插件仓重复复制内核或提交二进制运行时）：

```bash
pip install -e .
# Windows 可选：拉取 GitHub Release 便携运行时或升级内核
pwsh -File scripts/install-runtime.ps1
```

2. **重启 DSH 并配置 Key**：在 DSH 侧栏打开「记忆」，于 DSH 凭据、`DEEPSEEK_API_KEY` 或插件设置中填入 Key 即可开启后台抽取（未配置也会本地保留原文）。

---

## 📖 文档导航

- **[详细使用指南](docs/guide-zh.md)** / **[Detailed Guide (EN)](docs/guide-en.md)** — 完整对比表、并发压测与常见问题 FAQ
- **[完整用户手册](docs/manual-zh.md)** — 完整配置项、备份迁移与运维说明
- **[独立内核主仓 `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** · **[发布说明](RELEASE.md)** · **[更新日志](CHANGELOG.md)** · **[MIT License](LICENSE)**
