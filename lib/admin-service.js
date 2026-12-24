import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildPythonEnv,
  hasHippoKernel,
  hasPip,
  listCandidatePythons,
  managedPylibsDir,
  pythonRunnable,
} from './runtime-helpers.js'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
const HELPER_SCRIPT = join(LIB_DIR, 'admin-helper.py')
const DEFAULT_TIMEOUT_MS = 15_000
const INSTALL_TIMEOUT_MS = 240_000
const HIPPO_ZIP_URL = 'https://github.com/Shoren-Syi/hippo-proxy/archive/refs/heads/main.zip'
const HIPPO_GIT_URL = 'git+https://github.com/Shoren-Syi/hippo-proxy.git@main'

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
  const out = { ...base }
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], v)
    } else {
      out[k] = v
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

function toYamlValue(val, indent = 0) {
  if (val === null || val === undefined) return 'null'
  if (typeof val === 'boolean' || typeof val === 'number') return String(val)
  if (typeof val === 'string') return JSON.stringify(val)
  if (Array.isArray(val)) return JSON.stringify(val)
  if (typeof val === 'object') {
    const pad = ' '.repeat(indent)
    return Object.entries(val)
      .map(([k, v]) => {
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          return `${pad}${k}:\n${toYamlValue(v, indent + 2)}`
        }
        return `${pad}${k}: ${toYamlValue(v, indent + 2)}`
      })
      .join('\n')
  }
  return JSON.stringify(val)
}

function atomicWrite(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, filePath)
}

function readKeyFromConfigText(text) {
  const m = String(text || '').match(/api_key:\s*["']?([^\s"'#]+)/)
  return m?.[1] || ''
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
  const existingText = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf8') : ''
  const existingKey = readKeyFromConfigText(existingText)

  if (action === 'config_get') {
    const sanitized = deepMerge(defaults, {})
    sanitized.deepseek.api_key = ''
    return {
      ok: true,
      fallbackMode: true,
      kernelInstalled: false,
      version: '',
      configPath: cfgPath,
      configExists: existsSync(cfgPath),
      apiKeyInConfig: Boolean(existingKey),
      apiKeyMasked: maskKey(existingKey),
      config: sanitized,
      defaults,
      runtime,
    }
  }
  if (action === 'config_save') {
    const merged = deepMerge(defaults, params?.config || {})
    const newKey = String(merged?.deepseek?.api_key || '').trim()
    if (params?.clearApiKey) merged.deepseek.api_key = ''
    else if (!newKey && existingKey) merged.deepseek.api_key = existingKey
    const header = `# 叙界记忆 · 海马体内核配置（由 DSH 设置页保存）\n# 更新时间：${new Date().toISOString()}\n\n`
    atomicWrite(cfgPath, `${header}${toYamlValue(merged)}\n`)
    const finalKey = merged.deepseek.api_key || ''
    const sanitized = deepMerge(merged, {})
    sanitized.deepseek.api_key = ''
    return {
      ok: true,
      saved: true,
      fallbackMode: true,
      kernelInstalled: false,
      configPath: cfgPath,
      apiKeyInConfig: Boolean(finalKey),
      apiKeyMasked: maskKey(finalKey),
      config: sanitized,
      defaults,
      runtime,
    }
  }
  if (action === 'config_reset') {
    const fresh = buildDefaultConfig(dbPath)
    if (params?.keepApiKey !== false && existingKey) fresh.deepseek.api_key = existingKey
    atomicWrite(cfgPath, `# 叙界记忆 · 默认配置\n\n${toYamlValue(fresh)}\n`)
    const sanitized = deepMerge(fresh, {})
    sanitized.deepseek.api_key = ''
    return {
      ok: true,
      reset: true,
      fallbackMode: true,
      kernelInstalled: false,
      configPath: cfgPath,
      apiKeyInConfig: Boolean(fresh.deepseek.api_key),
      apiKeyMasked: maskKey(fresh.deepseek.api_key),
      config: sanitized,
      defaults,
      runtime,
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
    const timer = setTimeout(() => {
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
  mkdirSync(pylibsDir, { recursive: true })
  const env = buildPythonEnv(process.env, pylibsDir)
  const candidates = listCandidatePythons(config, packageRoot, dbPath)

  // Prefer a Python that already has pip
  let installerPy = candidates.find((py) => hasPip(py, env))
  if (!installerPy) {
    // Try bootstrapping pip via ensurepip on any runnable Python
    const runnable = candidates.find((py) => pythonRunnable(py, env))
    if (runnable) {
      await runProcess(runnable, ['-m', 'ensurepip', '--upgrade'], { env, timeoutMs: 60_000 })
      if (hasPip(runnable, env)) installerPy = runnable
    }
  }
  if (!installerPy) {
    return {
      ok: false,
      error: '未找到可用的 pip（DSH 内置精简 Python 可能不含 pip）。请先安装 Python 3.11+（勾选 Add to PATH）后重试，或在终端运行：pip install "hippo-proxy @ git+https://github.com/Shoren-Syi/hippo-proxy.git@main"',
    }
  }

  const attempts = [
    ['-m', 'pip', 'install', '--upgrade', '--target', pylibsDir, HIPPO_ZIP_URL],
    ['-m', 'pip', 'install', '--upgrade', '--target', pylibsDir, HIPPO_GIT_URL],
  ]

  let lastErr = ''
  for (const args of attempts) {
    const res = await runProcess(installerPy, args, { env, timeoutMs: INSTALL_TIMEOUT_MS })
    if (res.code === 0) {
      const checkEnv = buildPythonEnv(process.env, pylibsDir)
      const ok = hasHippoKernel(installerPy, checkEnv)
      if (ok) {
        return {
          ok: true,
          installed: true,
          python: installerPy,
          pylibsDir,
          log: (res.stdout || '').split(/\r?\n/).slice(-8).join('\n'),
        }
      }
    }
    lastErr = (res.stderr || res.stdout || '').trim().split(/\r?\n/).slice(-6).join('\n')
  }

  return {
    ok: false,
    error: `自动安装 hippo-proxy 失败：${lastErr.slice(0, 360) || '请检查网络连接（需访问 GitHub 与 PyPI）'}`,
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
    const timer = setTimeout(() => {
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
  dbPath,
  configPath = '',
  config = {},
  packageRoot = '',
  getRuntimeInfo = () => ({}),
  restartKernel = async () => false,
  extractNow = async () => ({ ok: false, error: '内核暂不可用' }),
}) {
  const resolveActivePython = () => (typeof getPython === 'function' ? getPython() : python)

  return async function dispatch(action, params = {}) {
    if (action === 'runtime_info') {
      return { ok: true, ...getRuntimeInfo() }
    }
    if (action === 'restart_kernel') {
      const restarted = await restartKernel()
      return { ok: restarted, restarted, ...getRuntimeInfo(), ...(restarted ? {} : { error: '内核重启未就绪，请先确认已安装 hippo-proxy 内核' }) }
    }
    if (action === 'extract_now') {
      return extractNow(params)
    }
    if (action === 'install_kernel') {
      const inst = await installHippoKernel({ config, packageRoot, dbPath })
      if (!inst.ok) return { ...inst, runtime: getRuntimeInfo() }
      const restarted = await restartKernel()
      return {
        ok: true,
        installed: true,
        restarted,
        python: inst.python,
        pylibsDir: inst.pylibsDir,
        runtime: getRuntimeInfo(),
      }
    }

    const activePy = resolveActivePython()
    const pylibsDir = managedPylibsDir(dbPath)
    const env = buildPythonEnv(process.env, pylibsDir)
    const installed = hasHippoKernel(activePy, env)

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
}
