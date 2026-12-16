<div align="center">

<img src="docs/assets/hero-banner-zh.svg" alt="叙界记忆 — 让记忆自然涌现，让 AI 的长度不止于上下文" width="100%" />

<br />

# 叙界记忆 1.1.19

**让记忆自然涌现，让 AI 的长度不止于上下文 ✨**

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?style=flat-square&color=93c5fd&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![Platform](https://img.shields.io/badge/Windows-x64%20开箱即用-f9a8d4?style=flat-square)](#运行环境)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](LICENSE)

**简体中文** · [English](README.en.md)

[记忆星海](#-推开侧栏看见一座会呼吸的记忆星海) · [自然涌现](#-当记忆变成自然涌现聊天会有什么不同) · [星海架构](#-一段记忆如何自然涌现) · [实测效果](#实测效果) · [接它回家](#-60-秒把小海马接回家) · [升级与安心备份](#-你的记忆只住在你这里) · [常见问题](#-常见问题)

</div>

<br />

> *上下文窗口总有尽头，但那些认真聊过的夜、随口提过的喜欢、还没实现的约定，不该随着滚动条滑过就彻底消失。*
>
> **叙界记忆**想做的，不是一台冷冰冰的检索机器——而是给你的 DeepSeek Harness (DSH) 住进一只安静的小海马 🫧。
> 它会把对话里值得记住的瞬间轻轻接住，让重要的事恒久发光、寻常的琐事随时间温柔沉淀；当你某天突然问起 **「还记得以前……」**，记忆便会像星光一样，在恰逢其时的那一刻自然涌现。

> [!TIP]
> **不是 DSH 用户，也想把这只小海马带给其他 AI？**
> 如果你想为任意 OpenAI 兼容客户端（DeepSeek / OpenAI / Ollama / vLLM / SillyTavern）或 **Claude Code / Cursor / Codex CLI (MCP)** 装上同款记忆大脑，请移步独立内核仓库：**[`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)**（`pip install hippo-proxy`）。
> 本仓库是它面向 **DeepSeek Harness (DSH)** 的官方原生插件版本，自带侧栏三维星图、宿主级守护与 Windows x64 运行时，装上就能聊天。

---

## 🌌 推开侧栏，看见一座会呼吸的记忆星海

<div align="center">
  <img src="docs/memory-board.gif" alt="叙界记忆看板：三层记忆场与节点关联动态演示" width="100%" />
  <p><sub>DSH 侧栏实机画面 · 每一颗微光星点都是一段真实发生过的回忆，随着你们的对话慢慢生长、连线、呼吸</sub></p>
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

## ✨ 当记忆变成自然涌现，聊天会有什么不同？

我们不想为了“让 AI 记住”去部署笨重的向量数据库，也不想每次聊天把几千字陈年旧账硬塞进提示词里。叙界记忆用**单文件 SQLite + 海马体遗忘动力学**，悄悄打磨出了六件温柔又扎实的小事：

<table>
<tr>
<td width="50%" valign="top">

**🫧 悄悄记住，锚定你当时的原话**
聊天时完全不用刻意喊“请记住这个”。小海马会安静收好每一轮原文，并在配置 API Key 后提炼事件、偏好、人物与摘要；每条记忆都牵着你当时的**原话**，不怕越记越走样，没抽到事件时也能零成本捞回原话兜底。

</td>
<td width="50%" valign="top">

**🌙 温柔地遗忘，但从不真正丢失**
就像人脑一样，普通日常会按艾宾浩斯曲线从 `hot → warm → cold` 轻轻淡出，不拿陈年琐事打扰当下的聊天；可一旦你主动提起 *「以前 / 之前 / 当时」*，它就能穿透冷层，把那段久远的记忆重新捧回你面前。

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💫 跨过新会话，依然认识你**
新开一个话题窗口，不必再一次次自我介绍。关于你的长期事实与性格偏好默认**跨会话继承**，而每个独立会话里的具体事件、计划与小存疑仍彼此隔离——既记得你是谁，又不串戏。

</td>
<td width="50%" valign="top">

**🪶 恰逢其时地出现，也替你省心省钱**
采用 `A:人设 → B:人物卡 → C:珍藏/事实 → D:涌现回忆 → E:动态区 → 锚点` 的稳定顺序装配上下文，让上游 **KV 前缀缓存稳定命中约 72%**；并且通过同步缓存注入，**绝不拖慢首字回复**。

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🪐 记忆不是黑盒，是一座可以回看的星图**
不再是看不懂的一堆浮点向量。随时推开 DSH 侧栏「记忆」，转动三维星海、点开任意一颗星回味当时的对话、把珍贵的约定钉进「重点标注」，或者一键维护与备份。

</td>
<td width="50%" valign="top">

**🏡 安静守候，零深夜偷跑调用**
本地内核每 60 秒做一次纯本地六步心跳（计划 / 存疑 / 情绪 / 层级 / 巩固 / 好奇心），每天悄悄存一份 `VACUUM INTO` 热备份。**挂机 24 小时 0 次模型调用**，任何故障都会温柔降级，绝不打断你的正常对话。

</td>
</tr>
</table>

### 为什么不用传统向量库？

| 体验对比 | 全量历史硬塞 | 传统向量库 + Embedding | **叙界记忆（SQLite WAL + 海马体内核）** |
| :--- | :--- | :--- | :--- |
| **陪伴成本** | 聊久了 Token 暴涨 | Docker + 向量库 + 嵌入模型（GB 级） | **单文件小库 · 仅占 `59 MB` 内存 · 零显存** |
| **前缀缓存** | 超窗前可命中 | **频繁失效**（碎片重排击穿缓存） | **~72% 稳定命中**（固定前缀结构省钱又快） |
| **日期与人名** | 窗口内精确 | 语义相近容易张冠李戴 | **确定性检索** + 事实时间台账（`0.000` 矛盾） |
| **时间感** | 超出长度一刀切失忆 | 扁平 Top-K，旧噪音越堆越多 | **艾宾浩斯遗忘曲线** + 怀旧穿透自然浮现 |
| **可见可控** | 只能疯狂往上翻记录 | 看不见、改不了的黑盒向量 | **侧栏三维互动星图** + 原话溯源 + 每日热备 |

---

## 🪐 一段记忆如何自然涌现

<div align="center">
  <img src="docs/assets/architecture-zh.svg" alt="一段记忆如何自然涌现：从倾听对话到三维星海的完整链路" width="100%" />
</div>

<br />

在侧栏的三维记忆星海里，每一段回忆都有属于自己的温柔去处：

| 星海区域 | 微光色彩 | 它在替你守护什么 |
| :--- | :---: | :--- |
| **持久记忆 · 星辰恒亮** | 🔵 冰蓝上环 | 关于你的长期事实、偏好与重要的人，跨过一次次新对话依然恒久发亮。 |
| **重点标注 · 珍藏星匣** | 🟡 暖金中环 | 你亲手钉住或格外重要的约定与瞬间，任凭时光流逝也永不衰减。 |
| **遗忘权重池 · 潮汐记忆** | 🟢 极光下环 | 随艾宾浩斯曲线轻轻起伏的事件记忆（`hot → warm → cold`），该安静时沉淀，想念时浮现。 |
| **存疑星环 · 好奇微光** | ✦ 粉紫外环 | 还没完全拿准的小细节，悄悄挂在外圈星环里，等下次聊起时向你确认。 |

---

## 实测效果

感性的愿景，也配得上扎实可靠的工程底气。以下全部数据由内置基准脚本（`eval_all.py` / `loadtest.py` / `cost_report.py`）在单文件 SQLite WAL、**零向量库、零 GPU** 下实机测得：

### 200 轮长对话召回与 Token 成本（`eval_all.py`，50 针测试集）

| 模式 | 召回率 | 事实矛盾率 | 每轮平均 Token | 相对全量成本 | 装配 p50 耗时 | 24h 挂机调用 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `none`（仅最近 5 轮 + 人设） | `6.0%` | `0.000` | `549` | `12.4%` (`1.00x`) | `0 ms` | `0` |
| `full`（全量历史重读，8k 上限） | `100.0%` | `0.000` | `4,412` | `100.0%` (`8.04x`) | `2 ms` | `0` |
| **叙界记忆（`hippo-proxy` 内核）** | **`100.0%`** | **`0.000`** | **`745`** | **`16.9%`（省 83.1%）** | **`3 ms`** | **`0`** |

### 并发稳定度与每月花销参考

<table>
<tr>
<td width="52%" valign="top">

**🛡️ 8,001 条记忆并发压测（`loadtest.py`）**
- 整个 SQLite WAL 记忆库仅 **`4.87 MB`**
- 20 并发 × 100 流式请求：**`0.0%` 错误率** · **`0` 次锁库报错**
- 代理端到端 p50 **`186 ms`** / p95 **`240 ms`**
- 峰值常驻内存仅 **`59 MB` RSS**
- 10 万条记忆 19.3 分钟浸泡压测：`0` 错误，`86.3 rps`

</td>
<td width="48%" valign="top">

**☕ 每月 API 花销估算（`cost_report.py`）**

按每轮 `745` 输入 + `250` 输出 token、`72%` 前缀缓存命中（已含后台抽取摊销）：

| 聊天频率 | 日均轮次 | 大约每月花销 |
| :--- | :---: | :---: |
| 偶尔闲聊 | `20 轮/天` | **`¥2.13 / 月`**（不到半杯豆浆） |
| 每日相伴 | `100 轮/天` | **`¥10.64 / 月`** |
| 深度长聊 | `500 轮/天` | **`¥53.19 / 月`** |

</td>
</tr>
</table>

---

## 🚀 60 秒，把小海马接回家

### 第一步：安装插件

确认已安装 **DeepSeek Harness (DSH)**，在终端执行一行命令即可：

```bash
dsh plugin --profile <你的profile> add dsh-plugin-xujie-memory@1.1.19
```

也可以直接在 DSH 的 **「添加插件」** 页面搜索 `dsh-plugin-xujie-memory` 一键安装。

### 第二步：重启并推开记忆星海

安装完成后**重启 DSH**，在左侧栏点开 **「记忆」**，就能看到属于你的三维记忆看板，并在「状态」页确认小海马内核已经就位。

### 第三步：配好抽取用的 API Key

> [!IMPORTANT]
> **仅登录 DeepSeek 账户 ≠ 配置了抽取 API Key 哦！**
> 请在以下任一处填入有效 Key，小海马就能开始为你提炼结构化记忆：
> 1. **DSH 凭据服务**（最推荐）
> 2. 环境变量 `DEEPSEEK_API_KEY`
> 3. 插件设置页
>
> 还没配 Key 也没关系：插件依然会默默帮你记下对话原文，等你配好 Key 后再开启提炼。

### 运行环境

- **Windows x64**：安装包内已经打包好完整 Python 运行时，真正做到装完即用，自动拉起本地内核。
- **macOS / Linux**：需本机已安装 Python `>= 3.11` 与内核依赖，详见 [`RELEASE.md`](RELEASE.md)。

---

## 🏡 你的记忆，只住在你这里

> [!WARNING]
> **从 `0.7.x` 升级的小提醒：** 新内核升级了全新的记忆架构与数据库路径，**不会自动导入 `0.7.x` 旧数据**。升级前请记得先备份旧数据库与 DSH profile。

| 文件 / 目录 | 本地路径 | 它是做什么的 |
| :--- | :--- | :--- |
| 记忆星海主库 | `~/.hippo/mem.db` | 单文件 SQLite WAL，珍藏全部原文、事件、事实与人物 |
| 小海马运行日志 | `~/.hippo/kernel.log` | 启动、抽取与心跳记录，遇到小状况先看它 |
| 每日安心快照 | `~/.hippo/backups/` | 每天自动 `VACUUM INTO` 热备份（默认留存最近 7 份） |

**Windows 更新小贴士**：升级前请先在看板「状态」页点击停止内核（或结束占用插件内 `python.exe` 的进程，避免 Windows 文件锁引发 `EPERM`），再装新版并重启 DSH；数据库会带跨进程文件锁自动平滑迁移。更多回退细则见 [`RELEASE.md`](RELEASE.md)。

### 使用前的小约定

- **隐私边界**：你的数据库 100% 存在自己电脑里。开启模型抽取时，对话片段会发往你配置的模型服务商，召回记忆也会随对话请求发送，费用按服务商标准计算。
- **抽取直觉**：小海马会根据语境判断“值不值得记”——生活交流与故事细节往往收获满满，纯过程性指令可能提取较少（代码对话已专门内置「工程记忆」提示词增强）。
- **可选 QQ 桥接**：默认安静关闭；依赖第三方 OneBot 协议端且尚未完成真实 QQ 联调，如需尝鲜请自行评估账号风控风险。

---

## 💬 常见问题

<details>
<summary><b>装完重启后，侧栏没看到「记忆」入口？</b></summary>

1. 确认已经**完全重启 DSH**。
2. 检查安装时的 `--profile` 是否正是当前打开的 profile。
3. 打开 `~/.hippo/kernel.log` 看看小海马有没有留下启动提示。

</details>

<details>
<summary><b>聊了好一会儿，星海里还是空空的？</b></summary>

1. 打开看板「状态」页，看看「待抽队列」和「最近一次抽取结果」。
2. 确认已经在 DSH 凭据服务、`DEEPSEEK_API_KEY` 或插件设置里填好了有效 Key。
3. 简短寒暄有时会被判定为无需入库，聊一些偏好、经历、计划或小约定就会很快长出星点啦 ✨

</details>

<details>
<summary><b>直接用浏览器访问 <code>/api/hippo.board</code> 提示 401？</b></summary>

这是为了守护你的隐私：`/api/hippo.board` 强制校验 DSH 会话鉴权，所以请从 DSH 侧栏「记忆」打开看板。如果想要浏览器直连独立版 `/board`，欢迎看看独立内核 [`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)。

</details>

<details>
<summary><b>卸载插件会把我的回忆一起删掉吗？</b></summary>

**不会的。** 卸载插件后，`~/.hippo/` 里的主库、每日备份和日志都会完好留着；只有你亲自删除 `~/.hippo/` 时才会彻底清空。

</details>

---

<div align="center">

[`hippo-proxy` 独立内核](https://github.com/Shoren-Syi/hippo-proxy) · [上线与排查说明](RELEASE.md) · [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [安全与隐私](SECURITY.md) · [问题反馈](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/issues) · [MIT License](LICENSE)

<br />

<sub>✨ 愿每一段认真聊过的对话，都不必被遗忘在滚动条的尽头。如果小海马温暖了你的 AI，欢迎点一颗 ⭐ Star！</sub>

</div>
