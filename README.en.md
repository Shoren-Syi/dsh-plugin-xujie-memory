# Xujie Memory 2.0 for DeepSeek Harness

![Xujie](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/hero-banner-en.svg)

[中文](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory#readme) · [Windows release](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest)

The plugin records direct user statements in SQLite and combines lexical matching, synonyms, optional on-device Chinese embeddings and feedback. It can use a preference during an ordinary task, adapt to explicit corrections and leave the memory section empty. In local mode the budget defaults to 200 estimated tokens and up to three summaries. The main chat provider still receives relevant context and may charge for it.

**Windows x64**. Start DSH once, then quit fully. Unzip the Windows-x64 release and run `安装.cmd`. The installer expects PowerShell 7.2+, the default desktop profile and DSH's CPython 3.12 x64. It verifies the offline bundle, runs the encoder and backs up existing data. Keep `~/.hippo/packages`. Restart DSH and open Memory.

**Lightweight package**. Run `dsh plugin --profile desktop add dsh-plugin-xujie-memory@2.0.0` with your profile name and restart. Install the kernel in settings if prompted. The optional local encoder is available in the recall panel. These installation steps use the network. Use Python 3.11+ with pip, preferably 3.12.

Extraction rules and the encoder target Chinese. Local evaluation uses confirmed feedback, excluding each question's own votes. It cannot verify the truth of every memory. No training corpus or personal history is distributed. Keep your data directory, backups, exports and logs private. Automatic masking catches common patterns only. Separate databases for different users. Remote extraction and messaging integrations are optional.

MIT. See [notices](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/tree/master/docs/notices) for third-party terms.
