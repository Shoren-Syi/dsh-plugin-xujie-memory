<div align="center">

# 叙界记忆 1.1.19

### DeepSeek Harness (DSH) 官方记忆插件适配器 · 由 [`hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy) 零向量库内核驱动

给对话一座可以回看的记忆空间。<br>
从对话中整理值得记住的事件、事实与人物，在需要时按前缀缓存友好方式找回，并在三维看板里看见它们的联系。

> **通用开发者 / 非 DSH 用户？** 只需要面向任意 OpenAI 兼容模型（DeepSeek / OpenAI / Ollama / vLLM / SillyTavern）的独立记忆代理 + 可视化图谱？请直接使用独立内核仓库与 PyPI 包：**[`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)**（`pip install hippo-proxy`）。本仓库作为其 **DeepSeek Harness (DSH)** 原生插件适配器存在，内置侧栏集成、宿主生命周期管理与 Windows x64 Python 运行时。

[![CI](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml/badge.svg)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?color=83aaff&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-efc683)](https://github.com/Shoren-Syi/hippo-proxy)
[![License](https://img.shields.io/badge/license-MIT-73d6c9)](LICENSE)
[![Platform](https://img.shields.io/badge/Windows-x64-91b5cc)](#运行环境)

[实测效果](#实测效果) · [快速安装](#快速安装) · [认识记忆看板](#认识记忆看板) · [升级与备份](#升级与备份) · [常见问题](#常见问题) · [English Summary](#english-summary)

</div>

---

![叙界记忆看板：三层记忆场与节点关联动态演示](docs/memory-board.gif)

<p align="center"><sub>记忆看板实机动态演示 · 三层记忆（持久记忆 / 重点标注 / 遗忘权重池）与外圈存疑星环，节点与关联随真实对话生长</sub></p>

<details>
<summary>📸 查看高清静态截图（全图视角 / 详情面板）</summary>

![叙界记忆看板：三层记忆、节点和关联](docs/memory-dashboard.png)
![记忆详情面板](docs/board-detail.png)

</details>

## 实测效果

以下指标由内置基准脚本（`eval_all.py` / `loadtest.py` / `cost_report.py`）实机复现产出，零向量数据库、单文件 SQLite WAL：

### 200 轮长对话召回与成本（`eval_all.py`，50 针测试集）

| 模式 | 召回率 | 事实矛盾率 | 每轮平均 Token | 相对全量成本 | 装配 p50 耗时 | 24h 挂机调用 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `none`（最近 5 轮 + 人设） | `6.0%` | `0.000` | `549` | `12.4%` (`1.00x`) | `0 ms` | `0` |
| `full`（全量历史重读，8k 上限） | `100.0%` | `0.000` | `4,412` | `100.0%` (`8.04x`) | `2 ms` | `0` |
| **叙界记忆（`hippo-proxy` 内核）** | **`100.0%`** | **`0.000`** | **`745`** | **`16.9%`（省 83.1%）** | **`3 ms`** | **`0`** |

### 并发压测与月度费用（`loadtest.py` + `cost_report.py`）

- **8,001 条事件并发压测**：SQLite WAL 仅 **`4.87 MB`**，20 并发 × 100 流式请求 **`0.0%` 错误率**、**`0` 次 `database is locked`**，代理 p50 **`186 ms`** / p95 **`240 ms`**，进程峰值内存仅 **`59 MB` RSS**。
- **月度 API 费用估算**（每轮 745 输入 + 250 输出 token，72% 前缀缓存命中，含后台抽取摊销）：轻度（20 轮/天）**¥2.13/月** · 中度（100 轮/天）**¥10.64/月** · 重度（500 轮/天）**¥53.19/月**。

## 让记忆有迹可循

长对话里，重要的信息常常散落在许多轮消息中。叙界记忆接收 DSH 会话事件，由本地 `hippo-proxy` 内核整理事件、事实与人物信息，在当前会话需要时以固定前缀结构组装相关记忆。你也可以在侧栏打开看板，查看、搜索和管理这些内容。

| 能力 | 能做什么 |
| :--- | :--- |
| **自动记录** | 记录对话原文，并在配置 API key 后提取结构化记忆与会话摘要。 |
| **按需召回** | 检索当前会话的事件，并在配置允许时跨会话继承用户事实和特征。 |
| **记忆看板** | 在可交互的三维空间中查看记忆节点、关联和详情，按类型浏览。 |
| **状态与备份** | 查看待处理对话、最近抽取状态、每日自动热备份与一键维护。 |
| **可选 QQ 桥接** | 默认关闭，通过第三方 OneBot 协议端配置；目前尚未完成真实 QQ 联调。 |

## 认识记忆看板

看板将记忆组织在同一片空间里：

- 🔵 **持久记忆**：值得长期保留的事实与人物特征。
- 🟡 **重点标注**：被特别标记或钉住的内容，永不衰减。
- 🟢 **遗忘权重池**：按艾宾浩斯遗忘曲线随权重变化管理的事件记忆。
- ✦ **存疑池**：需要进一步确认的信息，以外围星环节点展示。

侧栏可切换事件、事实、人物、存疑、QQ 与状态。图中的连线和数量由实际数据决定。

## 快速安装

确保已安装 DeepSeek Harness（DSH），并选择要安装的 profile：

```bash
dsh plugin --profile <你的profile> add dsh-plugin-xujie-memory@1.1.19
```

也可以在 DSH 的「添加插件」界面输入 `dsh-plugin-xujie-memory`。安装完成后**重启 DSH**，在侧栏打开「记忆」。

首次使用时，请在 DSH 凭据服务、`DEEPSEEK_API_KEY` 环境变量或插件设置中配置抽取用的 API key。仅登录 DeepSeek 账户不等于配置了 API key；没有可用 key 时，插件仍可记录原文，但不会进行模型抽取。

### 运行环境

Windows x64 安装包内含 Python 运行时，插件会自动启动本地内核。其他平台需要可用的 Python 和内核依赖。更多安装与排查信息见 [上线说明](RELEASE.md)。

## 升级与备份

从 **0.7.x** 升级前，请先备份旧数据库和 DSH profile。新内核更换了记忆架构和数据库位置，**不会自动导入 0.7.x 的旧数据**。新版数据库升级方式与回退注意事项见 [上线说明](RELEASE.md)。

新版默认数据库位于 `~/.hippo/mem.db`，日志位于 `~/.hippo/kernel.log`。Windows 上更新插件前，请先停止占用插件内 Python 的内核进程，再安装新版并重启 DSH。

## 使用前了解

- 用户长期事实和特征可跨会话继承；事件、计划和存疑按会话隔离。
- 抽取效果受模型判断和对话内容影响，技术及过程性对话可能提取较少。
- QQ 桥接默认关闭；它依赖第三方协议端，真实 QQ 联调尚未完成，使用时需自行评估账号风险。
- 记忆数据库保存在本地。启用模型抽取时，对话片段会发送给你配置的模型服务；召回的记忆也可能作为提示词发给对话模型，相关请求按服务商价格计费。

## 常见问题

**安装后没有看到侧栏？** 重启 DSH，确认安装到了正在使用的 profile；然后查看 `~/.hippo/kernel.log`。

**为什么没有抽取出记忆？** 先确认已配置有效 API key，并在面板的「状态」页查看最近一次抽取结果。部分对话可能被判断为没有需要提取的内容。

**卸载会删除记忆吗？** 卸载插件后，`~/.hippo/` 下的数据库和日志会保留。

## English Summary

`dsh-plugin-xujie-memory` is the official **DeepSeek Harness (DSH)** plugin adapter powered by the standalone **[`hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** zero-vector-DB SQLite memory kernel (`pip install hippo-proxy`).

- **100% recall** on 200-turn benchmarks at **745 tok/turn** (-83.1% vs full replay), **59 MB peak RSS** on 8,001 events at 20 concurrency, **0 idle LLM calls/24h**.
- Ships with native DSH sidebar integration, interactive 3D memory field, lifecycle management, and a bundled Windows x64 Python runtime.
- Want the standalone proxy + visual graph for OpenAI, DeepSeek, Ollama, vLLM, or SillyTavern? Head to **[Shoren-Syi/hippo-proxy](https://github.com/Shoren-Syi/hippo-proxy)**.

---

<p align="center">
<a href="https://github.com/Shoren-Syi/hippo-proxy">hippo-proxy 独立内核</a> · <a href="RELEASE.md">安装与升级</a> · <a href="CHANGELOG.md">更新记录</a> · <a href="https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/issues">问题反馈</a> · <a href="LICENSE">MIT License</a>
</p>
