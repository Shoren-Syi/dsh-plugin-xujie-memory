import { randomUUID } from 'node:crypto'
import { isMapping, readConfig, serializeConfig } from './config-file.js'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildPythonEnv,
  hasHippoKernel,
  listCandidatePythons,
  managedPylibsDir,
} from './runtime-helpers.js'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
const HELPER_SCRIPT = join(LIB_DIR, 'admin-helper.py')
const DEFAULT_TIMEOUT_MS = 15_000
const INSTALL_TIMEOUT_MS = 240_000
const KERNEL_REVISION = '02139b5f760ca0a7735dac5715f1ea154ff34466'
const KERNEL_SOURCES = [
  `https://github.com/Shoren-Syi/hippo-proxy/archive/${KERNEL_REVISION}.zip`,
  `git+https://github.com/Shoren-Syi/hippo-proxy.git@${KERNEL_REVISION}`,
]

export const PYTHON_ADMIN_ACTIONS = new Set([
  'config_get',
  'config_save',
  'config_reset',
  'persona_get',
  'persona_save',
  'remember',
  'pin',
  'update_event',
  'delete_event',
  'resolve_doubt',
  'merge_entities',
  'forget_entity',
  'recall_test',
  'budget_status',
  'budget_reset',
  'doctor',
  'vacuum',
  'export_memories',
  'vitals',
  'add_plan',
  'dismiss_plan',
])

const DEFAULT_PERSONA = `# 我是谁

（在这里写 AI 的人设。这段会**每轮**都进上下文，请控制在 500 token 以内。）

## 行为准则

- 不确定的事，问一次就好，问完不再纠结。
- 不知道就说不知道。人也会忘事，这不是缺陷。
- 做不到的事可以直说，不要硬编。
`

export function buildDefaultConfig(dbPath = '~/.hippo/mem.db') {
  return {
    db_path: dbPath,
    xujie: { hybrid: true, semantic: true, history: true, automatic: true, economy: true, prompt_tokens: 200 },
    timezone: 'Asia/Shanghai',
    deepseek: {
      base_url: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      extract_model: 'deepseek-flash',
      temperature: 1.1,
      api_key: '',
      timeout: 120.0,
      thinking: '',
    },
    pricing: { input_miss_per_m: 2.0, input_hit_per_m: 0.5, output_per_m: 8.0 },
    session: { header: 'X-Hippo-Session', default: 'main' },
    budget: { daily_tokens: 500000, on_exceed: 'degrade' },
    pack: {
      persona_tokens: 500,
      cards_tokens: 400,
      pinned_tokens: 200,
      memory_tokens: 600,
      dynamic_tokens: 150,
      time_anchor_last: true,
    },
    digest: { enabled: true, min_new_turns: 8, refresh_minutes: 30 },
    maintenance: { enabled: true, recompute_hours: 24, consolidate_hours: 24, consolidate_summary: false },
    backup: { enabled: true, keep: 7, daily: true },
    reflect: { correction_hint: false, marker: '[纠正]', max_passive_per_day: 3 },
    retrieve: {
      raw_turns: true,
      raw_recent: false,
      cross_session: true,
      trigger_jaccard: 0.25,
      max_summaries: 8,
      max_raws: 2,
      min_weight: 0.15,
      max_candidates: 800,
      suffix_fallback: true,
      recent_days: 30,
      raw_max_tokens: 400,
      raw_min_budget: 200,
      min_interval_turns: 0,
    },
    rank: {
      w_keyword: 0.55,
      w_weight: 0.25,
      w_recency: 0.1,
      w_pinned: 0.1,
      w_soft_since: 0.05,
      summary_max_tokens: 80,
      memory_budget_ratio: 0.6,
    },
    decay: {
      half_life_days: { hot: 3, warm: 30, cold: 180 },
      recall_bonus: 0.2,
      arousal_bonus: 0.3,
      pinned_multiplier: 2.0,
    },
    weight: {
      half_life_by_w0: [[0.7, 180.0], [0.4, 30.0], [0.0, 3.0]],
      pinned_half_life: 36500.0,
      recall_hl_gain: 0.25,
      recall_cap: 5,
      hot: 0.7,
      warm: 0.3,
      hysteresis: 0.05,
      batch: 2000,
    },
    extract: {
      enabled: true,
      every_n_turns: 5,
      first_extract_user_turns: 2,
      retry_empty: false,
      coding_prompt: true,
      retry_min_chars: 20,
      window_tokens: 1200,
      prescreen: true,
      prescreen_mode: 'heuristic',
      heuristic_min_chars: 8,
      lexicon_path: '',
      temperature: 0.2,
      max_tokens: 1500,
      summary_repair: true,
      timeout: 90.0,
      retries: 1,
      degrade_to_raw: true,
      known_entities_limit: 40,
    },
    doubts: { max_per_turn: 1, cooldown_turns: 8, max_ask_count: 2, expire_days: 7, max_active: 20 },
    affect: {
      baseline: { joy: 60, sadness: 10, anger: 5, fear: 5, disgust: 5, surprise: 20 },
      tau_minutes: { joy: 180, sadness: 480, anger: 10, fear: 14, disgust: 240, surprise: 5 },
      delta_cap: 20,
    },
    curiosity: {
      daily_quota: 3,
      only_readonly: true,
      quiet_hours: [23, 8],
      queue_size: 5,
      busy_minutes: 30,
      response_hours: 24,
      pending_hours: 6,
      refractory_days: 3,
      stale_days: 30,
    },
    giveup: { levels: ['retry_alt', 'ask_help', 'partial', 'decline'], require_reason_on: 'decline' },
    heartbeat: {
      interval_seconds: 60,
      max_llm_calls_per_day: 10,
      mood_seconds: 300,
      tier_seconds: 3600,
      consolidate_hour: 3,
      escalate_max_context: 300,
      escalate_max_tokens: 120,
      escalate_temperature: 0.8,
    },
  }
}

function deepMerge(base, patch) {
  const out = structuredClone(base)
  for (const [k, v] of Object.entries(patch || {})) {
    if (['constructor', '__proto__', 'prototype'].includes(k)) continue
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v)
    } else {
      out[k] = structuredClone(v)
    }
  }
  return out
}

function maskKey(key) {
  const k = String(key || '').trim()
  if (!k) return ''
  if (k.length <= 8) return '*'.repeat(k.length)
  return `${k.slice(0, 4)}${'*'.repeat(Math.min(12, k.length - 8))}${k.slice(-4)}`
}

function atomicWrite(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp.${randomUUID()}`
  writeFileSync(tmp, content, { mode: 0o600 })
  renameSync(tmp, filePath)
}

function estimateTokensSimple(text) {
  const s = String(text || '')
  let cjk = 0
  let other = 0
  for (const ch of s) {
    if (ch.charCodeAt(0) > 0x2e7f) cjk += 1
    else other += 1
  }
  return Math.ceil((cjk * 1.5 + other / 4) * 1.1)
}

function fallbackNodeAction({ action, params, dbPath, configPath, getRuntimeInfo }) {
  const cfgPath = configPath || join(dirname(dbPath), 'config.yaml')
  const personaPath = join(dirname(dbPath), 'persona.md')
  const runtime = getRuntimeInfo()
  const defaults = buildDefaultConfig(dbPath)
  if (['config_get', 'config_save', 'config_reset'].includes(action)) {
    let existing
    try {
      existing = readConfig(cfgPath)
    } catch (error) {
      return { ok: false, error: error.message }
    }
    const reset = action === 'config_reset'
    const save = action === 'config_save'
    const patch = save ? params.config : {}
    if (!isMapping(patch) || 'upstream' in patch || (patch.deepseek && !isMapping(patch.deepseek))) {
      return { ok: false, error: '配置校验失败，请使用 deepseek 配置对象' }
    }
    const merged = reset ? structuredClone(defaults) : deepMerge(deepMerge(defaults, existing), patch)
    if (Object.keys(defaults).some(k => isMapping(defaults[k]) && !isMapping(merged[k])) ||
        Object.entries(defaults.xujie).some(([k, v]) => typeof merged.xujie[k] !== typeof v) ||
        !Number.isInteger(merged.xujie.prompt_tokens) || merged.xujie.prompt_tokens < 0 || merged.xujie.prompt_tokens > 600 ||
        !['heuristic', 'rules', 'off'].includes(merged.extract.prescreen_mode) ||
        !Number.isInteger(merged.extract.every_n_turns) || merged.extract.every_n_turns < 1) {
      return { ok: false, error: '配置校验失败，请检查参数类型和抽取选项' }
    }
    const clear = reset ? params.keepApiKey === false : save && params.clearApiKey
    const key = clear ? '' : String(patch.deepseek?.api_key || '').trim() || existing.deepseek?.api_key || ''
    merged.deepseek.api_key = key
    merged.db_path = dbPath
    if (save || reset) atomicWrite(cfgPath, serializeConfig(merged))
    merged.deepseek.api_key = ''
    return {
      ok: true, fallbackMode: true, kernelInstalled: false,
      ...(save ? { saved: true } : reset ? { reset: true } : {}),
      version: '', configPath: cfgPath, configExists: existsSync(cfgPath),
      apiKeyInConfig: Boolean(key), apiKeyMasked: maskKey(key),
      config: merged, defaults, runtime,
    }
  }
  if (action === 'persona_get') {
    const exists = existsSync(personaPath)
    const text = exists ? readFileSync(personaPath, 'utf8') : DEFAULT_PERSONA
    return {
      ok: true,
      fallbackMode: true,
      path: personaPath,
      exists,
      text,
      tokens: estimateTokensSimple(text),
      limit: 500,
    }
  }
  if (action === 'persona_save') {
    const text = String(params?.text || '')
    if (text.length > 32_000) return { ok: false, error: '人设文本过长（最多 32000 字符）' }
    atomicWrite(personaPath, text)
    return {
      ok: true,
      fallbackMode: true,
      path: personaPath,
      exists: true,
      tokens: estimateTokensSimple(text),
      limit: 500,
    }
  }
  if (action === 'doctor') {
    const logPath = join(dirname(dbPath), 'kernel.log')
    const logTail = existsSync(logPath)
      ? readFileSync(logPath, 'utf8').split(/\r?\n/).slice(-30).join('\n')
      : ''
    return {
      ok: true,
      fallbackMode: true,
      kernelInstalled: false,
      checks: [
        { name: 'hippo-proxy 记忆内核', ok: false, detail: `尚未在当前 Python（${runtime.python || '未找到'}）检测到 hippo-proxy，请点击上方「一键安装海马体内核」` },
        { name: '托管依赖目录', ok: existsSync(managedPylibsDir(dbPath)), detail: managedPylibsDir(dbPath) },
        { name: '配置文件 config.yaml', ok: true, detail: `${cfgPath}（${existsSync(cfgPath) ? '已存在' : '使用默认值'}）` },
        { name: '记忆数据库', ok: existsSync(dbPath), detail: existsSync(dbPath) ? dbPath : `尚未创建：${dbPath}` },
      ],
      logTail,
      runtime,
    }
  }
  return {
    ok: false,
    kernelInstalled: false,
    error: '尚未安装 hippo-proxy 记忆内核，请先点击「一键安装海马体内核」',
  }
}

function runProcess(cmd, args, { env, timeoutMs = INSTALL_TIMEOUT_MS } = {}) {
  return new Promise((resolve) => {
    let timer
    let settled = false
    const finish = (res) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(res)
    }
    let proc
    try {
      proc = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      finish({ code: -1, stdout: '', stderr: error instanceof Error ? error.message : String(error) })
      return
    }
    const out = []
    const err = []
    timer = setTimeout(() => {
      try { proc.kill() } catch { /* ignore */ }
      finish({ code: -1, stdout: Buffer.concat(out).toString('utf8'), stderr: '安装超时（超过 4 分钟），请检查网络连接' })
    }, timeoutMs)
    timer.unref?.()
    proc.stdout?.on('data', (c) => out.push(c))
    proc.stderr?.on('data', (c) => err.push(c))
    proc.on('error', (error) => {
      finish({ code: -1, stdout: '', stderr: error instanceof Error ? error.message : String(error) })
    })
    proc.on('close', (code) => {
      finish({
        code: typeof code === 'number' ? code : -1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      })
    })
  })
}

export async function installHippoKernel({ config = {}, packageRoot = '', dbPath }) {
  const pylibsDir = managedPylibsDir(dbPath)
  mkdirSync(dirname(pylibsDir), { recursive: true })
  const env = { ...buildPythonEnv(), PIP_DISABLE_PIP_VERSION_CHECK: '1', PIP_NO_INPUT: '1' }
  delete env.PYTHONPATH
  const candidates = listCandidatePythons(config, packageRoot, dbPath)
  const temp = mkdtempSync(join(dirname(pylibsDir), '.hippo-install-'))
  try {
    // Prefer an existing pip. If necessary bootstrap pip in a disposable
    // venv, never into DSH's own Python or the user's global environment.
    let installer = ''
    const runnable = []
    for (const py of candidates) {
      const check = await runProcess(py, ['-c',
        'import sys, importlib.util; sys.exit(1 if sys.version_info < (3, 11) else 0 if importlib.util.find_spec("pip") else 2)',
      ], { env, timeoutMs: 5000 })
      if (check.code === 0) { installer = py; break }
      if (check.code === 2) runnable.push(py)
    }
    if (!installer) {
      for (const py of runnable) {
        const venv = join(temp, 'venv')
        const res = await runProcess(py, ['-m', 'venv', venv], { env, timeoutMs: 60_000 })
        if (res.code === 0) {
          installer = process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python')
          break
        }
      }
    }
    if (!installer) return { ok: false, error: '未找到带 pip 或 venv 的 Python 3.11+，请检查 pythonPath。' }

    let reason = ''
    for (const source of KERNEL_SOURCES) {
      const staged = join(temp, randomUUID())
      const res = await runProcess(installer, [
        '-m', 'pip', 'install', '--no-input', '--target', staged, source,
      ], { env })
      if (res.code !== 0) {
        reason = res.stderr.split(/\r?\n/).filter(Boolean).at(-1) || '下载失败'
        continue
      }
      const check = await runProcess(installer, ['-S', '-c',
        'import hippo.dsh_kernel, yaml; from pathlib import Path; assert (Path(hippo.__file__).parent / "data" / "board.html").is_file()',
      ], { env: buildPythonEnv(env, staged), timeoutMs: 20_000 })
      if (check.code !== 0) {
        reason = '内核导入或看板文件校验失败'
        continue
      }

      const previous = join(temp, 'previous')
      if (existsSync(pylibsDir)) renameSync(pylibsDir, previous)
      try {
        renameSync(staged, pylibsDir)
      } catch (err) {
        if (existsSync(previous)) renameSync(previous, pylibsDir)
        throw err
      }
      return { ok: true, installed: true, pylibsDir }
    }
    return { ok: false, error: '自动安装失败，请检查 GitHub 与 PyPI 连接。' +
      reason.replace(/https?:\/\/\S+/g, '[下载地址]').slice(0, 240) }
  } catch {
    return { ok: false, error: '无法更新托管依赖，请检查磁盘权限或关闭占用该目录的其他内核。' }
  } finally {
    // A failed rollback must not delete the last working installation.
    if (existsSync(pylibsDir) || !existsSync(join(temp, 'previous'))) {
      try { rmSync(temp, { recursive: true, force: true }) } catch { /* file still in use */ }
    }
  }
}

export function runAdminHelper({
  python,
  dbPath,
  configPath = '',
  pylibsDir = '',
  action,
  params = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!PYTHON_ADMIN_ACTIONS.has(action)) {
    return Promise.resolve({ ok: false, error: `不支持的操作：${action}` })
  }
  if (!python) {
    return Promise.resolve({ ok: false, error: '未检测到可用 Python 运行时' })
  }
  return new Promise((resolve) => {
    const env = buildPythonEnv(process.env, pylibsDir || managedPylibsDir(dbPath))
    let timer
    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }

    let proc
    try {
      proc = spawn(python, [HELPER_SCRIPT], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (error) {
      finish({ ok: false, error: `无法启动管理助手：${error instanceof Error ? error.message : String(error)}` })
      return
    }

    const stdoutChunks = []
    const stderrChunks = []
    timer = setTimeout(() => {
      try { proc.kill() } catch { /* ignore */ }
      finish({ ok: false, error: '操作超时，请稍后重试' })
    }, timeoutMs)
    timer.unref?.()

    proc.stdout?.on('data', (chunk) => stdoutChunks.push(chunk))
    proc.stderr?.on('data', (chunk) => stderrChunks.push(chunk))
    proc.on('error', (error) => {
      finish({ ok: false, error: `管理助手异常：${error instanceof Error ? error.message : String(error)}` })
    })
    proc.on('close', () => {
      const out = Buffer.concat(stdoutChunks).toString('utf8').trim()
      if (!out) {
        const err = Buffer.concat(stderrChunks).toString('utf8').trim()
        finish({ ok: false, error: err ? `内核管理错误：${err.slice(0, 240)}` : '内核未返回数据（请确认已安装 hippo-proxy）' })
        return
      }
      try {
        finish(JSON.parse(out))
      } catch {
        finish({ ok: false, error: '内核返回了无法解析的响应' })
      }
    })

    proc.stdin.on('error', () => finish({ ok: false, error: '管理助手无法接收请求' }))
    try {
      proc.stdin.end(JSON.stringify({ action, dbPath, configPath, params }))
    } catch (error) {
      finish({ ok: false, error: `发送管理请求失败：${error instanceof Error ? error.message : String(error)}` })
    }
  })
}

export function createAdminDispatcher({
  python,
  getPython,
  getRuntime,
  dbPath,
  configPath = '',
  config = {},
  packageRoot = '',
  getRuntimeInfo = () => ({}),
  restartKernel = async () => false,
  extractNow = async () => ({ ok: false, error: '内核暂不可用' }),
}) {
  const pylibsDir = managedPylibsDir(dbPath)
  const installing = new Map()
  let mutations = Promise.resolve()
  async function resolveRuntime() {
    if (getRuntime) return getRuntime()
    const py = typeof getPython === 'function' ? await getPython() : python
    return { python: py, installed: hasHippoKernel(py, buildPythonEnv(process.env, pylibsDir)) }
  }

  async function dispatch(action, params) {
    if (action === 'runtime_info') {
      if (getRuntime) await getRuntime()
      return { ok: true, ...getRuntimeInfo() }
    }
    if (action === 'restart_kernel') {
      const restarted = await restartKernel()
      return { ok: restarted, restarted, ...getRuntimeInfo(), ...(restarted ? {} : { error: '内核重启未就绪，请先确认已安装 hippo-proxy 内核' }) }
    }
    if (action === 'extract_now') {
      return extractNow(params)
    }
    if (action === 'install_semantic') {
      const { python: activePy, installed } = await resolveRuntime()
      if (!installed) return { ok: false, error: '请先安装记忆内核' }
      const result = await runProcess(activePy, [join(LIB_DIR, 'install_semantic.py'), '--db', dbPath], {
        env: buildPythonEnv(), timeoutMs: 600_000,
      })
      if (result.code !== 0) return { ok: false, error: '语义组件未安装成功，请检查 Hugging Face、PyPI 连接和目录权限。原检索仍可使用。' }
      const restarted = await restartKernel()
      return { ok: restarted, installed: true, restarted, error: restarted ? '' : '组件已安装，请重启记忆内核' }
    }
    if (action === 'install_kernel') {
      const inst = await installHippoKernel({ config, packageRoot, dbPath })
      if (!inst.ok) return { ...inst, runtime: getRuntimeInfo() }
      const restarted = await restartKernel()
      return {
        ok: true,
        installed: true,
        restarted,
        python: getRuntimeInfo().python,
        pylibsDir: inst.pylibsDir,
        runtime: getRuntimeInfo(),
      }
    }

    if (!PYTHON_ADMIN_ACTIONS.has(action)) return { ok: false, error: '不支持的操作', status: 400 }
    const { python: activePy, installed } = await resolveRuntime()

    if (!installed) {
      return fallbackNodeAction({ action, params, dbPath, configPath, getRuntimeInfo })
    }

    const result = await runAdminHelper({ python: activePy, dbPath, configPath, pylibsDir, action, params })
    if (result?.ok) {
      result.kernelInstalled = true
      if (action === 'config_save' || action === 'config_reset') {
        const restarted = await restartKernel()
        result.restarted = restarted
        result.runtime = getRuntimeInfo()
      } else if (action === 'config_get' || action === 'doctor') {
        result.runtime = getRuntimeInfo()
      }
    }
    return result
  }

  return (action, params = {}) => {
    if (!isMapping(params)) return Promise.resolve({ ok: false, status: 400, error: 'params 必须是对象' })
    if (installing.has(action)) return installing.get(action)
    if (!['config_save', 'config_reset', 'restart_kernel', 'install_kernel', 'install_semantic'].includes(action)) {
      return dispatch(action, params)
    }
    const job = mutations.then(() => dispatch(action, params))
    mutations = job.catch(() => {})
    if (action.startsWith('install_')) {
      installing.set(action, job.finally(() => { installing.delete(action) }))
      return installing.get(action)
    }
    return job
  }
}
