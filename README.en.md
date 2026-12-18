<div align="center">

<img src="docs/assets/hero-banner-en.svg" alt="Xujie Memory — Let memory emerge naturally, beyond the context window" width="100%" />

<br />

# Xujie Memory (`dsh-plugin-xujie-memory`)

**Let memory emerge naturally — so your AI reaches beyond the context window ✨**

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![Platform](https://img.shields.io/badge/Windows-x64%20%7C%20macOS%20%7C%20Linux-f9a8d4?style=flat-square)](#-bring-the-little-hippo-home-in-60s)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](LICENSE)

[简体中文](README.md) · **English** · [Detailed Guide](docs/guide-en.md) · [Core Kernel `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)

</div>

<br />

> *Context windows always end — but late-night talks, passing favorites, and quiet promises shouldn't vanish when they scroll out of view.*
> Official **DeepSeek Harness (DSH)** plugin powered by the standalone [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy) kernel.

---

## 🌌 Open the Sidebar, Step Into a Living Starfield

<div align="center">
  <img src="docs/memory-board.gif" alt="Xujie Memory 3D Starfield live animation" width="100%" />
  <p><sub>Live inside the DSH sidebar — every glowing star is a real moment from your chats, quietly connecting over time</sub></p>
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
  <img src="docs/assets/metrics-strip-en.svg" alt="Xujie Memory benchmarks: 100% recall, -83.1% tokens, 59 MB RAM, 0 idle calls" width="100%" />
</div>

---

## ✨ Why It Feels Different

<table>
<tr>
<td width="50%" valign="top">

**🫧 Verbatim Anchoring · Zero Vector DB**
Built on `hippo-proxy` (SQLite WAL + FTS5 BM25): **100% recall** and **-83.1% token cost** across 200-turn benchmarks without Docker or GPUs.

</td>
<td width="50%" valign="top">

**🌙 Gentle Ebbinghaus Decay**
Trivia fades softly (`hot → warm → cold`), while nostalgic cues (*"before"*, *"back then"*) reach into cold storage to wake memories up.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**⚡ Prefix-Cache Friendly & Zero Chat Lag**
Packs context in steady `A→B→C→D→E→Anchor` order (~72% KV cache hit) with synchronous host caching so first-token latency stays untouched.

</td>
<td width="50%" valign="top">

**🏡 100% Local Heartbeat**
60s local maintenance + daily `VACUUM INTO` hot backups with **0 idle LLM calls** and fail-open supervision.

</td>
</tr>
</table>

<div align="center">
  <img src="docs/assets/architecture-en.svg" alt="How a Memory Emerges Naturally in Xujie Memory" width="100%" />
</div>

---

## 🚀 Bring the Little Hippo Home in 60s

1. **Install the plugin & upstream `hippo-proxy` kernel** (no duplicated kernel or binary runtime inside Git):

```bash
pip install -e .
# Windows helper (optional portable runtime from Releases or kernel upgrade):
pwsh -File scripts/install-runtime.ps1
```

2. **Restart DSH & configure key**: Open **Memory** in the sidebar and set `DEEPSEEK_API_KEY` in DSH Credentials or plugin settings.

---

## 📖 Documentation

- **[Detailed Guide (EN)](docs/guide-en.md)** · **[详细指南 (ZH)](docs/guide-zh.md)** · **[Full Manual (ZH)](docs/manual-zh.md)**
- **[Standalone Kernel `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** · **[Release Notes](RELEASE.md)** · **[Changelog](CHANGELOG.md)** · **[MIT License](LICENSE)**
