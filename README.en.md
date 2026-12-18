<div align="center">

<img src="docs/assets/hero-banner-en.svg" alt="Xujie Memory — DeepSeek Harness Memory Plugin powered by hippo-proxy" width="100%" />

<br />

# Xujie Memory (`dsh-plugin-xujie-memory`)

[![CI](https://img.shields.io/github/actions/workflow/status/Shoren-Syi/dsh-plugin-xujie-memory/test.yml?branch=master&style=flat-square&label=CI&color=86efdb)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/actions/workflows/test.yml)
[![Core Kernel](https://img.shields.io/badge/kernel-hippo--proxy-fde68a?style=flat-square)](https://github.com/Shoren-Syi/hippo-proxy)
[![License: MIT](https://img.shields.io/badge/License-MIT-c4b5fd?style=flat-square)](LICENSE)

[简体中文](README.md) · **English** · [Detailed Guide](docs/guide-en.md) · [Core Kernel (`hippo-proxy`)](https://github.com/Shoren-Syi/hippo-proxy)

</div>

---

**Xujie Memory** is the official **DeepSeek Harness (DSH)** plugin wrapper around [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy). It handles DSH lifecycle hooks, synchronous prompt injection, sidebar 3D memory board routing, and optional QQ bridging — while relying directly on `hippo-proxy` instead of duplicating the Python kernel or committing binary runtimes into Git.

## Key Features

- **Zero-Vector-DB SQLite WAL + FTS5**: Deterministic retrieval with verbatim anchoring and Ebbinghaus forgetting curves.
- **Prefix-Cache Friendly Injection**: Synchronous `A→B→C→D→E` context assembly keeps KV prefix caches warm without blocking first tokens.
- **Sidebar 3D Memory Starfield**: Interactive `/api/hippo.board` view with daily `VACUUM INTO` backups and zero idle LLM calls.

## Quickstart

1. Install the upstream `hippo-proxy` kernel dependency:

```bash
pip install -e .
```

On Windows, you can also run `scripts/install-runtime.ps1` (or download a prebuilt runtime archive from [GitHub Releases](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases)).

2. Enable the plugin in DSH and configure `DEEPSEEK_API_KEY` for background extraction (raw turn persistence works offline without a key).

## Documentation

- **[Detailed Guide (EN)](docs/guide-en.md)** · **[详细指南 (ZH)](docs/guide-zh.md)** · **[Full Manual (ZH)](docs/manual-zh.md)**
- **Non-DSH clients (OpenAI Proxy / Claude Code / Cursor MCP)**: Use [**`Shoren-Syi/hippo-proxy`**](https://github.com/Shoren-Syi/hippo-proxy) directly.

## License

Released under the [MIT License](LICENSE).
