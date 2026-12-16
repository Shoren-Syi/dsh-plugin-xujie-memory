<div align="center">

<img src="docs/assets/hero-banner-zh.svg" alt="叙界记忆 — DeepSeek Harness 官方长期记忆插件，由 hippo-proxy 零向量库内核驱动" width="100%" />

<br />

# 叙界记忆 1.1.19

**DeepSeek Harness (DSH) 官方长期记忆插件适配器 · 由 [`hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy) 零向量库内核驱动**

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=73d6c9)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?style=flat-square&color=83aaff&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-efc683?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![Platform](https://img.shields.io/badge/Windows-x64%20Bundled-b49cff?style=flat-square)](#运行环境)
[![License: MIT](https://img.shields.io/badge/License-MIT-73d6c9?style=flat-square)](LICENSE)

**简体中文** · [English](README.en.md)

[记忆看板](#-三维记忆看板) · [实测效果](#实测效果) · [核心能力](#-为什么选择叙界记忆) · [系统架构](#-系统架构与四层记忆场) · [快速安装](#-60-秒快速安装) · [升级与备份](#-升级与数据备份) · [常见问题](#-常见问题)

<br />

给对话一座可以回看的记忆空间。<br />
自动从对话中沉淀值得记住的事件、事实与人物，在需要时以**前缀缓存友好**的方式精准找回，并在侧栏**三维星图**里看见它们的生长与联系。

</div>

> [!TIP]
> **非 DSH 用户 / 通用大模型开发者？**
> 如果你需要面向任意 OpenAI 兼容模型（DeepSeek / OpenAI / Ollama / vLLM / SillyTavern）或 **Claude Code / Cursor / Codex CLI (MCP)** 的独立记忆代理与可视化图谱，请直接使用独立内核仓库与 PyPI 包：**[`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)**（`pip install hippo-proxy`）。
> 本仓库作为其 **DeepSeek Harness (DSH)** 原生插件适配器存在，内置侧栏集成、宿主生命周期守护与 Windows x64 Python 运行时。

---

## 🌌 三维记忆看板

<div align="center">
  <img src="docs/memory-board.gif" alt="叙界记忆看板：三层记忆场与节点关联动态演示" width="100%" />
  <p><sub>DSH 侧栏实机动态演示 · 三层记忆场（持久记忆 / 重点标注 / 遗忘权重池）与外圈存疑星环，节点与连线随真实对话自动生长</sub></p>
</div>

<details>
<summary>📸 查看高清实机截图（全图视角 · 节点详情面板 · 事件检索列表）</summary>

<br />

| 全图视角 · 三层记忆星环 | 节点详情 · 原文溯源与关联 |
| :---: | :---: |
| ![全图视角](docs/memory-dashboard.png) | ![节点详情面板](docs/board-detail.png) |

| 事件列表 · 权重层级与关键词检索 |
| :---: |
| ![事件检索列表](docs/board-list.png) |

</details>

<br />

<div align="center">
  <img src="docs/assets/metrics-strip-zh.svg" alt="核心实测指标：200轮 100.0% 召回、省 83.1% Token、峰值 59 MB 内存、0 次 24h 挂机调用" width="100%" />
</div>

---

## 实测效果

以下指标由内置基准脚本（`eval_all.py` / `loadtest.py` / `cost_report.py`）实机复现产出，**零向量数据库、单文件 SQLite WAL、零 GPU 依赖**：

### 200 轮长对话召回与 Token 成本（`eval_all.py`，50 针测试集）

| 模式 | 召回率 | 事实矛盾率 | 每轮平均 Token | 相对全量成本 | 装配 p50 耗时 | 24h 挂机调用 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `none`（仅最近 5 轮 + 人设） | `6.0%` | `0.000` | `549` | `12.4%` (`1.00x`) | `0 ms` | `0` |
| `full`（全量历史重读，8k 上限） | `100.0%` | `0.000` | `4,412` | `100.0%` (`8.04x`) | `2 ms` | `0` |
| **叙界记忆（`hippo-proxy` 内核）** | **`100.0%`** | **`0.000`** | **`745`** | **`16.9%`（省 83.1%）** | **`3 ms`** | **`0`** |

### 并发压测与月度 API 费用估算

<table>
<tr>
<td width="52%" valign="top">

**🔥 8,001 条事件并发压测（`loadtest.py`）**
- 单文件 SQLite WAL 仅 **`4.87 MB`**
- 20 并发 × 100 流式请求：**`0.0%` 错误率** · **`0` 次 `database is locked`**
- 代理端到端 p50 **`186 ms`** / p95 **`240 ms`**
- 进程峰值常驻内存仅 **`59 MB` RSS**
- 10 万条浸泡压测 19.3 分钟：`0` 错误，`86.3 rps`，句柄稳定

</td>
<td width="48%" valign="top">

**💰 月度 API 费用参考（`cost_report.py`）**

按每轮 `745` 输入 + `250` 输出 token、`72%` 前缀缓存命中（含后台抽取摊销）：

| 使用强度 | 日均轮次 | 预估月费 |
| :--- | :---: | :---: |
| 轻度使用 | `20 轮/天` | **`¥2.13 / 月`** |
| 中度使用 | `100 轮/天` | **`¥10.64 / 月`** |
| 重度使用 | `500 轮/天` | **`¥53.19 / 月`** |

</td>
</tr>
</table>

---

## ✨ 为什么选择叙界记忆？

大多数长期记忆方案需要额外启动向量数据库与 Embedding 模型，不仅占用数 GB 内存，还会因为每次重排上下文碎片导致上游 **KV Prefix Cache 失效**。叙界记忆采用**确定性 SQLite WAL + FTS5 BM25 融合内核**，在成本、速度与可观测性上全面面向个人长对话场景优化：

| 对比维度 | 全量历史重读 | 向量库 + Embedding | **叙界记忆（SQLite WAL + FTS5）** |
| :--- | :--- | :--- | :--- |
| **运行开销** | 无状态（Token 成本爆炸） | Docker + 向量库 + 嵌入模型（GB 级） | **单文件 SQLite · `59 MB` 峰值内存 · 0 显存** |
| **KV 前缀缓存** | 截断前可命中 | **高频破坏**（碎片重排击穿缓存） | **~72% 稳定命中**（`A→B→C→D→E` 固定装配） |
| **日期、人名与否定** | 窗口内精确 | 余弦相似度易误召回 | **确定性检索** + 事实时间台账（`0.000` 矛盾） |
| **遗忘与回溯** | 到达上限硬截断 | 扁平 Top-K（陈旧噪音堆积） | **艾宾浩斯遗忘曲线** + 显式回忆穿透冷层 |
| **可见性与可控性** | 只能翻原始聊天记录 | 黑盒浮点向量 | **侧栏三维交互看板** + 原话锚定溯源 + 每日热备 |

### 核心能力一览

<table>
<tr>
<td width="50%" valign="top">

**📝 自动记录与原话锚定**
实时捕获 DSH 会话原文，配置 API Key 后后台静默提取结构化事件、事实、人物特征与会话摘要；记忆条目始终锚定原话（`raw`），并在无事件命中时提供零调用「原话兜底」。

</td>
<td width="50%" valign="top">

**⚡ 前缀缓存友好装配**
将上下文严格按 `A:人设 → B:实体卡 → C:钉住/事实 → D:召回记忆 → E:动态区 → Anchor` 装配，同步缓存注入，宿主拼装提示词不等待网络，绝不拖慢首字延迟。

</td>
</tr>
<tr>
<td width="50%" valign="top">

**⏳ 遗忘 ≠ 丢失 & 跨会话边界**
事件按艾宾浩斯曲线随权重自然衰减（`hot / warm / cold`），日常过滤噪音，显式回忆（"以前 / 之前 / 当时"）可穿透冷层找回；用户长期事实跨会话继承，事件与存疑按会话隔离。

</td>
<td width="50%" valign="top">

**🌌 侧栏三维交互星图**
直接在 DSH 侧栏打开「记忆」面板，旋转缩放三维星环、点击节点查看原文与同会话关联、按事件/事实/人物/存疑/状态切换视图，支持一键维护与备份恢复。

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💓 零成本心跳与自动热备份**
本地内核每 60 秒执行六步纯本地心跳维护（计划 / 存疑 / 情绪 / 层级 / 巩固 / 好奇心）与每日 `VACUUM INTO` 热备份（保留最近 7 份），**结构上 0 次挂机 LLM 调用**。

</td>
<td width="50%" valign="top">

**🛡️ 宿主级守护与可选 QQ 桥接**
通过 `--parent-pid` 与宿主同生共死，任何内核故障自动降级为「本轮不注入」，绝不阻塞正常对话。内置可选 OneBot QQ 桥接（默认关闭，含并发预算闸门）。

</td>
</tr>
</table>

---

## 🏗️ 系统架构与四层记忆场

<div align="center">
  <img src="docs/assets/architecture-zh.svg" alt="叙界记忆 DSH 插件系统架构与前缀缓存友好装配流程" width="100%" />
</div>

<br />

记忆看板将每一条记忆自然安放在同一片空间里，连线与规模完全由你的真实对话数据驱动：

| 图层 | 视觉标识 | 承载内容与管理机制 |
| :--- | :---: | :--- |
| **持久记忆（Persistent）** | 🔵 冰蓝上环 | 值得长期保留的用户事实与人物特征，支持跨会话继承与时间台账覆写。 |
| **重点标注（Pinned）** | 🟡 鎏金中环 | 被特别标记或手动钉住的核心信息，权重永不衰减，优先装配。 |
| **遗忘权重池（Forgetting）** | 🟢 青绿下环 | 按艾宾浩斯遗忘曲线随权重动态演化的事件记忆（`hot → warm → cold`）。 |
| **存疑星环（Doubts）** | ✦ 紫光外环 | 尚未确认或存在歧义的候选信息，挂于外围星环等待后续对话印证。 |

---

## ⚡ 60 秒快速安装

### 1. 安装插件

确保已安装 **DeepSeek Harness (DSH)**，在终端中安装到目标 profile：

```bash
dsh plugin --profile <你的profile> add dsh-plugin-xujie-memory@1.1.19
```

或者直接在 DSH 的 **「添加插件」** 界面输入 `dsh-plugin-xujie-memory` 安装。

### 2. 重启并打开看板

安装完成后**重启 DSH**，在左侧栏点击 **「记忆」** 即可打开三维记忆看板，并在「状态」页查看本地内核版本、待抽队列与备份记录。

### 3. 配置模型抽取 API Key

> [!IMPORTANT]
> **仅登录 DeepSeek 账户不等于配置了抽取 API Key。**
> 请在以下任一位置配置有效 Key：
> 1. **DSH 凭据服务**（推荐）
> 2. 环境变量 `DEEPSEEK_API_KEY`
> 3. 叙界记忆插件设置页
>
> 没有可用 Key 时，插件仍会安全记录对话原文，但不会触发后台模型抽取。

### 运行环境

- **Windows x64**：安装包内已自带完整 Python 运行时，安装即用，插件会自动拉起本地内核。
- **macOS / Linux**：需本机具备 Python `>= 3.11` 及内核依赖（详见 [`RELEASE.md`](RELEASE.md)）。

---

## 🔄 升级与数据备份

> [!WARNING]
> **从 `0.7.x` 升级请注意：** 新内核彻底升级了记忆架构与数据库位置，**不会自动导入 `0.7.x` 旧数据**。升级前请务必手动备份旧数据库与 DSH profile。

| 数据文件 / 目录 | 默认路径 | 说明 |
| :--- | :--- | :--- |
| 主记忆库 | `~/.hippo/mem.db` | 单文件 SQLite WAL，包含全部原文、事件、事实与人物 |
| 本地内核日志 | `~/.hippo/kernel.log` | 内核启动、抽取与心跳运行日志，排查问题首选 |
| 自动热备份 | `~/.hippo/backups/` | 每日自动 `VACUUM INTO` 快照（默认保留最近 7 份） |

**Windows 升级步骤**：先在看板「状态」页停止内核（或结束占用插件内 `python.exe` 的进程，防止文件锁导致 `EPERM`），再安装新版并重启 DSH。数据库会自动执行带跨进程文件锁的安全迁移。更多回退与验收细则见 [`RELEASE.md`](RELEASE.md)。

---

## ⚠️ 使用前了解

- **隔离边界**：用户长期事实与人物特征默认跨会话继承（`retrieve.cross_session`）；事件、计划与存疑按会话隔离。
- **抽取特性**：抽取结果受模型判断与对话类型影响；高度过程性或纯指令式对话提取条目相对更少（代码对话已启用专门的「工程记忆」提示词增强）。
- **隐私与计费**：数据库 100% 存储在本地。启用模型抽取时，对话窗口会发送至你配置的模型服务商，召回记忆也会随对话请求发送，相关费用按服务商定价计费。
- **可选 QQ 桥接**：默认关闭；依赖第三方 OneBot 协议端，尚未完成真实 QQ 联调，启用前请自行评估账号风控风险。

---

## ❓ 常见问题

<details>
<summary><b>安装后侧栏没有看到「记忆」入口？</b></summary>

1. 确认安装完成后已**完全重启 DSH**。
2. 核对插件是否安装到了你当前正在使用的 `--profile`。
3. 检查 `~/.hippo/kernel.log` 查看本地内核是否正常启动。

</details>

<details>
<summary><b>聊了很久却没有抽取出记忆条目？</b></summary>

1. 打开看板「状态」页，检查最近一次抽取状态与待抽队列。
2. 确认已在 DSH 凭据服务、`DEEPSEEK_API_KEY` 或插件设置中配置有效 API Key。
3. 部分寒暄或过程性对话可能被模型判定为无需长期记录，属于正常现象。

</details>

<details>
<summary><b>直接用浏览器访问 <code>/api/hippo.board</code> 返回 401？</b></summary>

这是安全设计：`/api/hippo.board` 强制校验 DSH 会话鉴权，请直接通过 DSH 侧栏「记忆」打开看板。如果你需要独立浏览器访问 `/board`，欢迎使用独立代理版 [`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)。

</details>

<details>
<summary><b>卸载插件会删除我的历史记忆吗？</b></summary>

**不会。** 卸载插件后，`~/.hippo/` 下的数据库、热备份与日志均会完整保留。如需彻底清除用户数据，请手动删除 `~/.hippo/` 目录。

</details>

---

<div align="center">

**相关生态与文档**

[`hippo-proxy` 独立内核](https://github.com/Shoren-Syi/hippo-proxy) · [上线与排查说明](RELEASE.md) · [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [安全政策](SECURITY.md) · [问题反馈](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/issues) · [MIT License](LICENSE)

<br />

<sub>如果叙界记忆帮你的 AI 记住了重要瞬间，欢迎点一颗 ⭐ Star 支持！</sub>

</div>
