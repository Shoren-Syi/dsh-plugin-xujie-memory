# 贡献指南 · Contributing

感谢你对 **叙界记忆 (`dsh-plugin-xujie-memory`)** 的关注！欢迎提交 Issue、文档改进与 Pull Request。

> **想为通用记忆内核做贡献？**
> 本仓库是 [DeepSeek Harness (DSH)](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory) 的原生插件适配层。如果你的改动面向独立记忆代理、MCP Server、通用 CLI 或三维看板内核能力，请优先前往独立内核仓库 **[`Shoren-Syi/hippo-proxy`](https://github.com/Shoren-Syi/hippo-proxy)** 提交。

---

## 本地开发环境

### 环境要求

- **Node.js** `>= 20`（运行 DSH 插件适配层测试）
- **Python** `>= 3.11`（运行本地 `hippo` 内核单测）

### 安装开发依赖

```bash
git clone https://github.com/Shoren-Syi/dsh-plugin-xujie-memory.git
cd dsh-plugin-xujie-memory

# 安装 Python 内核与测试依赖
pip install -e ".[server,dev]"
```

### 运行测试套件

提交 PR 前，请确保本地 Python 与 Node.js 两套测试全部通过：

```bash
# 1. 运行 Python 内核单测（与 CI 一致，跳过慢压测）
python -m pytest -q --tb=short -m "not slow"

# 2. 运行 DSH 插件 Node.js 单测
node --test test/*.test.mjs
```

如需运行完整基准评测或压力测试，可参考 [`Makefile`](Makefile) 中的目标命令（如 `make test`、`make smoke`、`make e2e`）。

---

## 代码与文档规范

1. **零阻塞原则**：插件宿主侧（`lib/`）的任何异常必须降级为「本轮不注入记忆」，绝不阻塞 DSH 主对话流。
2. **零额外挂机开销**：后台维护、心跳与巩固逻辑应保持纯本地运行，不引入未授权的定时 LLM 调用。
3. **版本一致性**：如涉及发版变更，请同步检查 `package.json`、`hippo/__init__.py`、`README.md`、`RELEASE.md` 与 `CHANGELOG.md`，并确保 `tests/test_m62_version_sync.py` 通过。
4. **隐私与安全**：禁止在测试夹具、日志或提交记录中包含真实 API Key 或个人隐私对话内容。

---

## 提交 Pull Request

1. 从 `master` 分支切出特性分支（如 `feat/board-filter` 或 `fix/qq-reconnect`）。
2. 保持提交记录清晰、原子化（推荐使用 Conventional Commits，如 `feat:`、`fix:`、`docs:`、`chore:`）。
3. 填写 PR 模板中的变更说明与本地测试结果，等待 CI 绿灯即可合并。
