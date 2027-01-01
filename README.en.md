<div align="center">

<img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/hero-banner-en.svg" alt="Xujie Memory — Let memory emerge naturally, beyond the context window" width="100%" />

<br />

# Xujie Memory (`dsh-plugin-xujie-memory`)

**Let memory emerge naturally — so your AI reaches beyond the context window ✨**

[![npm](https://img.shields.io/npm/v/dsh-plugin-xujie-memory?style=flat-square&color=75dfd0&label=npm)](https://www.npmjs.com/package/dsh-plugin-xujie-memory)
[![GitHub Release](https://img.shields.io/github/v/release/Shoren-Syi/dsh-plugin-xujie-memory?style=flat-square&color=fda4af&label=Win%20Offline%20Bundle)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest)
[![GitHub Stars](https://img.shields.io/github/stars/Shoren-Syi/dsh-plugin-xujie-memory?style=flat-square&color=fde68a&label=Star)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory)
[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/LICENSE)

[简体中文](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/README.md) · **English** · [Windows Release](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest) · [How v2 Works](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/docs/v2.md) · [Core Kernel `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)

</div>

<br />

> *Context windows always end — but late-night talks, passing favorites, and quiet promises shouldn't vanish when they scroll out of view.*
> Local long-term memory plugin (v2.0.1) for **DeepSeek Harness (DSH)** powered by [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy). Records direct user facts, preferences, and plans on device, recalls them with 4-way hybrid search even when rephrased, and adapts naturally when you correct it.

---

## 🌌 Open the Sidebar, Step Into a Living Starfield

<div align="center">
  <img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/memory-board.gif" alt="Xujie Memory 3D Starfield live animation" width="100%" />
  <p><sub>Live inside the DSH sidebar — every glowing star is a real moment from your chats, quietly connecting over time</sub></p>
</div>

<details>
<summary>📸 Peek at high-resolution starfield views (Full Constellation · Memory Detail · Timeline Explorer)</summary>

<br />

| Full 3D Starfield | Inspect a Star · Original Words & Links |
| :---: | :---: |
| ![Full 3D Starfield](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/memory-dashboard.png) | ![Memory Detail](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/board-detail.png) |

| Browse Timeline · Search by Weight & Keywords |
| :---: |
| ![Event Explorer](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/board-list.png) |

</details>

<br />

<div align="center">
  <img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/metrics-strip-en.svg" alt="Xujie Memory v2.0.1 highlights: 4-way local hybrid recall, <=200 estimated tokens economy budget, $0 extra memory API cost, single local SQLite DB with auto masking" width="100%" />
</div>

---

## ✨ Why It Feels Different (v2.0.1)

<table>
<tr>
<td width="50%" valign="top">

**🫧 4-Way Local Hybrid Recall · Zero Vector DB**
Combines **lexical matching, synonyms, optional on-device Chinese embeddings, and feedback** in a single local SQLite database. Leaves the memory section empty when no reliable clue fits.

</td>
<td width="50%" valign="top">

**🧭 Natural Corrections & Honest Local Eval**
Explicit confirmations or corrections adjust future ranking automatically. Local evaluation runs leave-one-out checks on confirmed feedback only — never fabricated scores.

</td>
</tr>
<tr>
<td width="50%" valign="top">

**💰 Economy Mode by Default · Zero Extra API Cost**
Local parsing, embeddings, and evaluation run on your machine with **≤3 summaries / ~200 estimated tokens** per turn. Switch to full persona packing or remote extraction anytime in Settings.

</td>
<td width="50%" valign="top">

**🎛️ 3D Starfield & Native DSH Settings Console**
Inspect, pin, edit, archive, and audit the last 100 recalls right inside DSH — complete with Recall Log & Eval panel, Recall Playground, hot backups, and Markdown/JSON export.

</td>
</tr>
</table>

<div align="center">
  <img src="https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/architecture-en.svg" alt="How Xujie Memory v2.0.1 works: local parsing, 4-way hybrid recall, automatic feedback, and 3D starfield" width="100%" />
</div>

---

## 🚀 Bring the Little Hippo Home in 60s

### Option A: Windows x64 Offline Bundle (Recommended)

1. Launch DSH once, then **quit completely** (Windows x64, DSH 0.4.1, DSH's bundled CPython 3.12 x64, and PowerShell 7.2+ recommended).
2. Download the `Windows-x64` ZIP from [**GitHub Releases**](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest), extract it fully, and double-click **`安装.cmd`** (verifies the offline bundle, tests the Chinese encoder, backs up existing data, and installs into the `desktop` profile).
3. Restart DSH, open **Memory** in the sidebar → **Recall log & evaluation**, and confirm the local semantic encoder is ready (keep `~/.hippo/packages`).

### Option B: Lightweight Package via DSH CLI

```sh
dsh plugin --profile desktop add dsh-plugin-xujie-memory@2.0.1
```

- Replace `desktop` with your profile name and restart DSH (Python 3.11+ with pip, 3.12 recommended).
- Install the kernel in **Settings → Hippocampus Memory** if prompted, and optionally install the local semantic encoder from the recall panel (keyword & synonym recall works immediately without it).

---

## 🔒 Cost, Privacy & Boundaries

- **Cost**: Default local mode calls no extra paid LLM for parsing, embeddings, or evaluation. Your main DSH chat provider still receives the injected clues and bills according to its pricing. Enabling remote extraction or external bridges changes data flow and cost.
- **Privacy**: Keep `~/.hippo/mem.db`, configs, caches, backups, and exports private. Common secrets, emails, and phone numbers are masked at the plugin boundary (free text and historical databases are not exhaustively rewritten). Separate databases for different users.
- **Honesty**: Extraction rules and the encoder target Chinese and may miss or misclassify details; verify critical facts yourself. Every item can be inspected, undone, edited, or archived.

---

## 📖 Documentation & License

- **[How v2 Works & Data Boundaries (`docs/v2.md`)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/docs/v2.md)** · **[Install, Upgrade & Rollback (`RELEASE.md`)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/RELEASE.md)** · **[Changelog (`CHANGELOG.md`)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/CHANGELOG.md)**
- **[Standalone Kernel `hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** · **[Third-Party Notices (`docs/notices`)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/tree/master/docs/notices)** · **[MIT License](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/LICENSE)**

---

<div align="center">
  <sub>If the little star-hippo helped keep your favorite moments alive, consider giving us a <a href="https://github.com/Shoren-Syi/dsh-plugin-xujie-memory">⭐ on GitHub</a> ✨</sub>
</div>
