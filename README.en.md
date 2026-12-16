<div align="center">

<img src="docs/assets/hero-banner-en.svg" alt="Xujie Memory — Official DeepSeek Harness (DSH) Memory Plugin powered by hippo-proxy" width="100%" />

<br />

# Xujie Memory 1.1.19

**Official DeepSeek Harness (DSH) Long-Term Memory Plugin Adapter · Powered by [`hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)**

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=73d6c9)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?style=flat-square&color=83aaff&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-efc683?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![Platform](https://img.shields.io/badge/Windows-x64%20Bundled-b49cff?style=flat-square)](#runtime-environment)
[![License: MIT](https://img.shields.io/badge/License-MIT-73d6c9?style=flat-square)](LICENSE)

[简体中文](README.md) · **English**

[3D Memory Board](#-interactive-3d-memory-board) · [Benchmarks](#-measured-benchmarks) · [Why Xujie Memory](#-why-xujie-memory) · [Architecture](#-architecture--4-layer-memory-field) · [Quickstart](#-60-second-quickstart) · [FAQ](#-faq)

<br />

Give your conversations a living space to remember.<br />
Extracts meaningful events, facts, and entities from DSH chats, packs them in a **prefix-cache-friendly** order on recall, and visualizes their connections in an **interactive 3D sidebar graph**.

</div>

> [!TIP]
> **Not using DeepSeek Harness (DSH)?**
> Looking for a standalone zero-vector-DB memory proxy (`hippo serve`) or native MCP server (`hippo mcp`) for **OpenAI, DeepSeek, Ollama, vLLM, SillyTavern, Claude Code, or Cursor**?
> Head directly to the standalone kernel repository & PyPI package: **[`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** (`pip install hippo-proxy`).
> This repository is its official **DSH plugin adapter**, bundling native sidebar integration, host lifecycle supervision, and a ready-to-run Windows x64 Python runtime.

---

## 🌌 Interactive 3D Memory Board

<div align="center">
  <img src="docs/memory-board.gif" alt="Xujie Memory 3D Memory Field live animation" width="100%" />
  <p><sub>Live capture inside the DSH sidebar — 3-layer memory field (Persistent · Pinned · Forgetting) + outer Doubts halo growing organically from real conversations</sub></p>
</div>

<details>
<summary>📸 View high-resolution screenshots (Full 3D Field · Node Detail Inspector · Event Explorer)</summary>

<br />

| Full 3D Memory Field | Node Detail Inspector & Source Drill |
| :---: | :---: |
| ![Full 3D Memory Field](docs/memory-dashboard.png) | ![Node Detail Inspector](docs/board-detail.png) |

| Event List & Keyword Explorer |
| :---: |
| ![Event Explorer](docs/board-list.png) |

</details>

<br />

<div align="center">
  <img src="docs/assets/metrics-strip-en.svg" alt="Key measured metrics: 100.0% 200-turn recall, -83.1% token savings, 59 MB peak RAM, 0 idle LLM calls" width="100%" />
</div>

---

## 📊 Measured Benchmarks

Reproduced locally via the built-in benchmark suite (`eval_all.py` / `loadtest.py` / `cost_report.py`) on a **single SQLite WAL file with zero vector databases and zero GPU**:

### 200-Turn Long-Conversation Recall & Token Cost (`eval_all.py`, 50-needle suite)

| Mode | Recall | Fact Contradictions | Avg Tokens / Turn | Cost vs Full Replay | Pack p50 Latency | 24h Idle LLM Calls |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `none` (last 5 turns + persona) | `6.0%` | `0.000` | `549` | `12.4%` (`1.00x`) | `0 ms` | `0` |
| `full` (full replay, 8k cap) | `100.0%` | `0.000` | `4,412` | `100.0%` (`8.04x`) | `2 ms` | `0` |
| **Xujie Memory (`hippo-proxy`)** | **`100.0%`** | **`0.000`** | **`745`** | **`16.9%` (-83.1%)** | **`3 ms`** | **`0`** |

### Concurrency Stress Test & Estimated Monthly Cost

- **8,001-Event Concurrency Stress Test (`loadtest.py`)**: SQLite WAL file is only **`4.87 MB`**; 20 concurrent × 100 streaming requests achieved **`0.0%` error rate** and **`0` `database is locked`** errors; proxy p50 **`186 ms`** / p95 **`240 ms`**; peak process RSS only **`59 MB`**.
- **Estimated Monthly API Cost (`cost_report.py`)** (745 input + 250 output tokens/turn, ~72% prefix cache hit, extraction amortized): Light (20 turns/day) **¥2.13/mo** · Medium (100 turns/day) **¥10.64/mo** · Heavy (500 turns/day) **¥53.19/mo**.

---

## ✨ Why Xujie Memory?

| Dimension | Full History Replay | Vector DB + Embeddings | **Xujie Memory (`hippo-proxy` SQLite)** |
| :--- | :--- | :--- | :--- |
| **Runtime Footprint** | Stateless (prompt cost explodes) | Docker + Vector DB + Embedder (GBs) | **1 SQLite file · `59 MB` peak RAM · 0 GPU** |
| **KV Prefix Cache** | Preserved until truncation | **Broken** (shuffled chunks bust cache) | **~72% hit rate** via `A→B→C→D→E` packing |
| **Dates, Names & Negations** | Exact inside window | Fuzzy cosine false positives | **Deterministic FTS5 BM25** + temporal facts |
| **Forgetting & Recall** | Hard window cutoff | Flat Top-K (stale noise accumulates) | **Ebbinghaus decay** + cold nostalgia recall |
| **Observability** | Scroll raw transcript | Opaque float vectors | **Live 3D DSH sidebar graph** + raw drill-down |

### Highlights

<table>
<tr>
<td width="50%" valign="top">

**📝 Verbatim-Anchored Extraction**
Captures DSH turns automatically and extracts structured events, facts, entities, and digests asynchronously once an API key is configured. Memories remain anchored to original utterances (`raw`) with zero-LLM raw-turn fallback.

</td>
<td width="50%" valign="top">

**⚡ Prefix-Cache-Friendly Packing**
Assembles context strictly in `A:Persona → B:Cards → C:Pinned/Facts → D:Memory → E:Dynamic → Anchor` order via synchronous host caching — zero blocking on first-token latency.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**⏳ Ebbinghaus Forgetting & Session Boundaries**
Memories decay naturally across `hot / warm / cold` tiers so casual chats stay clean while explicit recall (*"before"*, *"earlier"*) penetrates cold storage. User facts inherit cross-session; events and doubts stay session-isolated.

</td>
<td width="50%" valign="top">

**🌌 Native 3D DSH Sidebar Field**
Browse events, facts, entities, doubts, backups, and kernel health right inside the DSH sidebar with interactive orbital zoom, node inspection, and one-click maintenance.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💓 Zero-Cost Local Heartbeat & Daily Backups**
Runs a 6-step pure-local maintenance tick every 60s plus daily `VACUUM INTO` hot backups (retaining the latest 7 snapshots) — **0 idle LLM calls** by construction.

</td>
<td width="50%" valign="top">

**🛡️ Crash-Safe Lifecycle & Optional QQ Bridge**
Supervised via `--parent-pid` watchdog with automatic fail-open degradation so memory errors never interrupt chat. Ships with an opt-in OneBot QQ bridge (disabled by default).

</td>
</tr>
</table>

---

## 🏗️ Architecture & 4-Layer Memory Field

<div align="center">
  <img src="docs/assets/architecture-en.svg" alt="Xujie Memory DSH Plugin System Architecture" width="100%" />
</div>

<br />

- 🔵 **Persistent Layer**: Long-lived user facts and character traits (inherited across sessions when enabled).
- 🟡 **Pinned Layer**: Explicitly starred or pinned highlights that never decay.
- 🟢 **Forgetting Pool**: Event memories governed by Ebbinghaus decay curves (`hot → warm → cold`).
- ✦ **Doubts Halo**: Outer-ring nodes holding unverified candidates awaiting future confirmation.

---

## ⚡ 60-Second Quickstart

1. **Install into your DeepSeek Harness profile**:

   ```bash
   dsh plugin --profile <your-profile> add dsh-plugin-xujie-memory@1.1.19
   ```

   Or search for `dsh-plugin-xujie-memory` in DSH's **Add Plugin** UI.

2. **Restart DSH** and open **Memory (记忆)** from the sidebar.

3. **Configure an extraction API key** in DSH Credentials, the `DEEPSEEK_API_KEY` environment variable, or plugin settings. (Signing into a DeepSeek account alone does not configure an extraction API key; without one, raw turns are still recorded locally without LLM extraction.)

### Runtime Environment

- **Windows x64**: Bundles a complete Python runtime out of the box — the local kernel starts automatically.
- **macOS / Linux**: Requires Python `>= 3.11` and kernel dependencies. See [`RELEASE.md`](RELEASE.md) for upgrade, backup, and rollback notes.

---

## ❓ FAQ

<details>
<summary><b>Memory sidebar doesn't appear after installation?</b></summary>

Restart DSH completely, confirm you installed into the active `--profile`, and inspect `~/.hippo/kernel.log`.

</details>

<details>
<summary><b>Why are no memories being extracted?</b></summary>

Check the **Status (状态)** tab in the board, verify an extraction API key is configured, and note that purely procedural or small-talk exchanges may intentionally yield no memory items.

</details>

<details>
<summary><b>Will uninstalling delete my memories?</b></summary>

No. `~/.hippo/mem.db`, daily backups, and logs remain intact after uninstalling. Remove `~/.hippo/` manually if you want a full wipe.

</details>

---

<div align="center">

[`hippo-proxy` Standalone Kernel](https://github.com/Shoren-Syi/hippo-proxy) · [Release Notes](RELEASE.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Issues](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/issues) · [MIT License](LICENSE)

</div>
