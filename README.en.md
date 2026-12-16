<div align="center">

<img src="docs/assets/hero-banner-en.svg" alt="Xujie Memory — Let memory emerge naturally, beyond the context window" width="100%" />

<br />

# Xujie Memory 1.1.19

**Let memory emerge naturally — so your AI reaches beyond the context window ✨**

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?style=flat-square&color=93c5fd&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![Platform](https://img.shields.io/badge/Windows-x64%20Bundled-f9a8d4?style=flat-square)](#runtime-environment)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](LICENSE)

[简体中文](README.md) · **English**

[3D Starfield](#-open-the-sidebar-step-into-a-living-starfield) · [Natural Emergence](#-when-memory-emerges-naturally) · [How It Grows](#-how-a-memory-emerges) · [Benchmarks](#-measured-benchmarks) · [Quickstart](#-bring-the-little-hippo-home-in-60s) · [FAQ](#-faq)

</div>

<br />

> *Context windows always end — but late-night talks, passing favorites, and quiet promises shouldn't vanish the moment they scroll out of view.*
>
> **Xujie Memory** isn't built to feel like a cold search engine. It brings a gentle little local hippocampus 🫧 into **DeepSeek Harness (DSH)**: catching meaningful moments as you talk, letting everyday trivia soften with time like real human memory, and lighting up the right star the instant you ask *"Do you remember back then…?"*

> [!TIP]
> **Not on DeepSeek Harness (DSH)?**
> Want this same zero-vector-DB memory brain for **OpenAI, DeepSeek, Ollama, vLLM, SillyTavern, Claude Code, or Cursor (MCP)**?
> Meet the standalone kernel & PyPI package: **[`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** (`pip install hippo-proxy`).
> This repository is its official **DSH native plugin**, complete with a 3D sidebar starfield, host supervision, and a bundled Windows x64 Python runtime.

---

## 🌌 Open the Sidebar, Step Into a Living Starfield

<div align="center">
  <img src="docs/memory-board.gif" alt="Xujie Memory 3D Starfield live animation" width="100%" />
  <p><sub>Live inside the DSH sidebar — every glowing star is a real moment from your chats, quietly connecting and breathing over time</sub></p>
</div>

<details>
<summary>📸 Peek at high-resolution starfield views (Full Constellation · Memory Detail · Timeline Explorer)</summary>

<br />

| Full 3D Starfield | Inspect a Star · Original Words & Links |
| :---: | :---: |
| ![Full 3D Starfield](docs/memory-dashboard.png) | ![Memory Detail](docs/board-detail.png) |

| Browse Timeline · Search by Weight & Keywords |
| :---: |
| ![Event Explorer](docs/board-list.png) |

</details>

<br />

<div align="center">
  <img src="docs/assets/metrics-strip-en.svg" alt="Xujie Memory warm and reliable benchmarks: 100% recall, -83.1% tokens, 59 MB RAM, 0 idle calls" width="100%" />
</div>

---

## ✨ When Memory Emerges Naturally

<table>
<tr>
<td width="50%" valign="top">

**🫧 Quietly Caught, Anchored to Your Real Words**
No need to say *"remember this!"* Xujie Memory saves turns gently in the background and distills events, preferences, people, and digests once your API key is set — always anchored to your original words (`raw`), with zero-LLM raw-turn fallback.

</td>
<td width="50%" valign="top">

**🌙 Gentle Forgetting, Never Truly Lost**
Just like us, ordinary moments softly fade along Ebbinghaus curves (`hot → warm → cold`) so stale noise stays out of the way — yet nostalgic cues (*"before"*, *"back then"*) reach right into cold storage to wake them back up.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💫 Knows You Across New Chats**
Start a fresh thread without re-introducing yourself. Long-term facts and traits inherit across sessions by default, while per-session events, plans, and doubts stay neatly scoped.

</td>
<td width="50%" valign="top">

**🪶 Light on Tokens, Zero Chat Lag**
Packs context in a steady `A:Persona → B:People → C:Pinned/Facts → D:Emerged Recall → E:Live → Anchor` order (~72% KV prefix cache hit) using synchronous host caching so first-token speed never slows down.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🪐 Transparent 3D Starfield, Not a Black Box**
No opaque float vectors. Open **Memory (记忆)** in the DSH sidebar to orbit your memories, read original transcripts, pin cherished promises, or trigger one-click backups.

</td>
<td width="50%" valign="top">

**🏡 Lives 100% Locally, Quiet at Night**
A 60-second pure-local heartbeat maintains moods, tiers, and daily `VACUUM INTO` hot backups (7 snapshots kept) with **0 idle LLM calls**. Fail-open supervision guarantees memory errors never break chat.

</td>
</tr>
</table>

---

## 🪐 How a Memory Emerges

<div align="center">
  <img src="docs/assets/architecture-en.svg" alt="How a Memory Emerges Naturally in Xujie Memory" width="100%" />
</div>

<br />

- 🔵 **Eternal Stars (Persistent)**: Long-lived facts and traits that travel with you across sessions.
- 🟡 **Keepsake Box (Pinned)**: Promises and highlights you star — they never fade.
- 🟢 **Tidal Pool (Forgetting)**: Everyday memories rising and softening with Ebbinghaus curves (`hot → warm → cold`).
- ✦ **Curious Halo (Doubts)**: Unconfirmed details orbiting gently on the outer ring until you clarify them.

---

## 📊 Measured Benchmarks

Warmth in spirit, rock-solid engineering underneath — reproduced locally on a **single SQLite WAL file, zero vector DB, zero GPU**:

| Mode | Recall (200-turn) | Fact Contradictions | Avg Tokens / Turn | Cost vs Full Replay | Pack p50 | 24h Idle LLM Calls |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `none` (last 5 turns + persona) | `6.0%` | `0.000` | `549` | `12.4%` (`1.00x`) | `0 ms` | `0` |
| `full` (full replay, 8k cap) | `100.0%` | `0.000` | `4,412` | `100.0%` (`8.04x`) | `2 ms` | `0` |
| **Xujie Memory (`hippo-proxy`)** | **`100.0%`** | **`0.000`** | **`745`** | **`16.9%` (-83.1%)** | **`3 ms`** | **`0`** |

- **8,001-Event Concurrency Stress Test**: `4.87 MB` SQLite WAL · 20 concurrent × 100 streaming requests · **`0.0%` errors** · **`0` lock errors** · **`59 MB` peak RSS**.
- **Estimated Monthly Cost**: Light (20 turns/day) **¥2.13/mo** · Medium (100 turns/day) **¥10.64/mo** · Heavy (500 turns/day) **¥53.19/mo**.

---

## 🚀 Bring the Little Hippo Home in 60s

1. **Install into your DeepSeek Harness profile**:

   ```bash
   dsh plugin --profile <your-profile> add dsh-plugin-xujie-memory@1.1.19
   ```

   Or search `dsh-plugin-xujie-memory` right inside DSH's **Add Plugin** screen.

2. **Restart DSH** and open **Memory (记忆)** in the sidebar.

3. **Add an extraction API key** in DSH Credentials, `DEEPSEEK_API_KEY`, or plugin settings. (Signing into a DeepSeek account alone does not configure an extraction API key; without one, raw turns are still safely saved locally.)

### Runtime Environment

- **Windows x64**: Bundles a ready-to-run Python runtime out of the box.
- **macOS / Linux**: Requires Python `>= 3.11` and kernel dependencies. See [`RELEASE.md`](RELEASE.md) for upgrade and rollback details.

---

## 💬 FAQ

<details>
<summary><b>Don't see the Memory sidebar after installing?</b></summary>

Fully restart DSH, double-check you installed to the active `--profile`, and peek at `~/.hippo/kernel.log`.

</details>

<details>
<summary><b>Why is my starfield still empty?</b></summary>

Check the **Status (状态)** tab to see pending turns and the latest extraction status, and make sure an extraction API key is configured. Small talk may naturally produce fewer entries — share a preference, story, or plan and watch the first stars appear ✨

</details>

<details>
<summary><b>Will uninstalling erase my memories?</b></summary>

Never. `~/.hippo/mem.db`, daily backups, and logs stay safely on disk unless you manually delete `~/.hippo/`.

</details>

---

<div align="center">

[`hippo-proxy` Standalone Kernel](https://github.com/Shoren-Syi/hippo-proxy) · [Release Notes](RELEASE.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Issues](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/issues) · [MIT License](LICENSE)

<br />

<sub>✨ May every meaningful conversation outlive the scrollback. Star ⭐ if the little hippo made your AI feel a little warmer!</sub>

</div>
