<div align="center">

<img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/hero-banner-zh.svg" alt="叙界记忆 — 让记忆自然涌现，让 AI 的长度不止于上下文" width="100%" />

<br />

# 叙界记忆（`dsh-plugin-xujie-memory`）

**让记忆自然涌现，让 AI 的长度不止于上下文 ✨**

[![npm](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?style=flat-square&color=75dfd0&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![GitHub Release](https://img.shields.io/github/v/release/Shoren-Syi/dsh-plugin-xujie-memory?style=flat-square&color=fda4af&label=Windows%20离线包)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest)
[![GitHub Stars](https://img.shields.io/github/stars/Shoren-Syi/dsh-plugin-xujie-memory?style=flat-square&color=fde68a&label=Star)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory)
[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/LICENSE)

**简体中文** · [English](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/README.en.md) · [Windows 离线包](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest) · [功能与数据边界](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/docs/v2.md) · [安装与回退](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/RELEASE.md) · [上游内核 `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)

</div>

<br />

> *上下文窗口总有尽头，但认真聊过的夜、随口提过的喜欢与约定，不该随着滚动条滑过就消失。*
> 为 **DeepSeek Harness (DSH)** 打造的本地长期记忆插件（v2.0.1），基于 [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy) 内核。平时照常聊天，叙界在本机整理明确的事实、偏好与约定；以后换个说法问起，或在需要相关偏好时，按需注入少量精准线索，还能边聊边自然纠偏。

---

## 🌌 推开侧栏，看见一座会呼吸的记忆星海

<div align="center">
  <img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/memory-board.gif" alt="叙界记忆看板：三层记忆场与节点关联动态演示" width="100%" />
  <p><sub>DSH 侧栏实机画面 · 每一颗微光星点都是一段真实发生过的回忆，随着对话自然生长、连线、呼吸</sub></p>
</div>

<details>
<summary>📸 展开高清星图定格（全景星海 · 点开一段回忆 · 翻阅记忆列表）</summary>

<br />

| 全景星海 · 三层记忆与外圈星环 | 点开星点 · 看回当时的原话与关联 |
| :---: | :---: |
| ![全图视角](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/memory-dashboard.png) | ![节点详情面板](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/board-detail.png) |

| 翻阅时间线 · 按权重与关键词找回瞬间 |
| :---: |
| ![事件检索列表](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/board-list.png) |

</details>

<br />

<div align="center">
  <img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/metrics-strip-zh.svg" alt="叙界记忆 v2.0.1 核心亮点：四路本地混合召回、省钱模式默认约200估算Token、默认本机整理零额外API费用、单文件本地SQLite与敏感遮盖" width="100%" />
</div>

---

## ✨ 为什么这样设计（v2.0.1）

<table>
<tr>
<td width="50%" valign="top">

**🫧 本地四路混合召回 · 零外置向量库**
结合**字词、同义词、本地中文语义模型与历史反馈**找线索，换个说法也能准确唤回；识别事实、偏好与约定并尽量跳过假设与提问，无可靠依据时主动留空不塞噪音。

</td>
<td width="50%" valign="top">

**🧭 对话自动纠偏 · 留一法真实评测**
对话中明确的确认或纠正直接优化下次排序；回答疑似使用过仅算弱信号，沉默不误判记错。本地仅用真实反馈按留一法复测，没有样本时不显示虚构分数。

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💰 默认省钱模式 · 零额外记忆 API 费**
整理、向量化与评测均默认在本机运行，无需另买抽取 API；每轮默认最多带入 **3 条短摘要**（约 **200 估算 Token**），也可在设置页随时切回完整人设与上游模型抽取。

</td>
<td width="50%" valign="top">

**🎛️ 三维星图 & 原生【海马体记忆】控制台**
DSH 侧栏星图支持手动记住、钉住、编辑、归档与**「回想记录与评测」**面板；设置页可视化掌控全部开关、预算、遗忘曲线、人设与热备份导出。

</td>
</tr>
</table>

<div align="center">
  <img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/architecture-zh.svg" alt="叙界记忆 v2.0.1 工作链路：从对话倾听、四路混合召回、自动纠偏到三维星海" width="100%" />
</div>

---

## 🚀 60 秒接它回家

### 方式 A：Windows 桌面离线包（推荐 · 开箱即用中文语义）

1. 先打开过一次 DSH，并**完全退出**（建议使用 Windows x64、DSH 0.4.1、DSH 自带的 Python 3.12 x64 和 PowerShell 7.2+）。
2. 前往 [**GitHub Releases**](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest) 下载名称含 `Windows-x64` 的 ZIP，完整解压后双击 **`安装.cmd`**（会自动校验离线包、试跑中文语义模型、备份已有数据库并安装到 `desktop` 配置）。
3. 重新打开 DSH，点击侧栏的 **「记忆」** → 打开 **「回想记录与评测」**，确认看到 **「本地语义就绪」** 即可（日常使用无需手动评分；请保留 `~/.hippo/packages` 下的本地安装包）。

### 方式 B：通过 DSH 命令行安装轻量版

```sh
dsh plugin --profile desktop add dsh-plugin-xujie-memory@2.0.1
```

- 使用其他配置时，将 `desktop` 替换为你已有的配置名，安装后重启 DSH（需 Python 3.11+，推荐 3.12）。
- 首次若缺少内核，在 **设置 →「海马体记忆」** 点击一键安装并启动；需要中文语义检索时，在 **「回想记录与评测」** 点击安装本地模型（语义组件未就绪时仍可用关键词与同义词）。

---

## 🔒 费用、隐私与边界

- **费用说明**：默认的本地模式不额外调用付费模型进行整理、向量化或评测；DSH 主对话仍按你所选服务计费，注入的少量记忆线索会随提示词发送给该服务。切换到远端抽取或启用外部桥接会改变数据流和费用。
- **隐私保护**：数据库（`~/.hippo/mem.db`）、配置、缓存、待补写记录、备份和导出文件均视为私人资料。常见密钥、邮箱、手机号等会在插件边界尽量遮盖；历史数据库不会被批量改写，遮盖无法覆盖所有姓名、地址与自由文本，不同使用者请分开数据库。
- **诚实边界**：本地规则可能漏记或误判，重要事项仍需自行核对；所有记录可随时在面板中查看、撤销、修改或归档。

---

## 📖 文档与许可

- **[功能与数据边界（`docs/v2.md`）](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/docs/v2.md)** · **[安装、升级与回退（`RELEASE.md`）](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/RELEASE.md)** · **[版本记录（`CHANGELOG.md`）](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/CHANGELOG.md)**
- **[上游独立内核 `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** · **[第三方组件与许可（`docs/notices`）](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/tree/master/docs/notices)** · **[MIT License](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/LICENSE)**

---

<div align="center">
  <sub>如果小海马帮你留住了珍贵的对话瞬间，欢迎去 <a href="https://github.com/Shoren-Syi/dsh-plugin-xujie-memory">GitHub 点一颗 ⭐</a> 支持开源 ✨</sub>
</div>
