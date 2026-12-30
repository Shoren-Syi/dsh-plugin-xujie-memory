import { spawn, spawnSync } from 'node:child_process'
import { offlineRoot, prepareOffline } from './offline-runtime.js'
import { readConfig } from './config-file.js'
import { existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'

const DEFAULT_PORT = 8766

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

export function expandUser(p) {
  if (!p) return p
  if (p === '~') return homedir()
  if (p.startsWith('~/') || p.startsWith('~\\')) return join(homedir(), p.slice(2))
  return p
}

export function sessionKey(session) {
  if (!session) return 'main'
  if (typeof session === 'string') return session
  return String(session.id ?? session.header?.id ?? session.sessionId ?? session.key ?? 'main')
}

/** 从事件数据里取纯文本。宿主正文在 data.content 的 text 块里。 */
export function extractText(data) {
  if (!data) return ''
  const content = data.message?.content ?? data.content
  if (typeof content === 'string') return content.trim()
  const parts = Array.isArray(content) ? content : []
  return parts
    .filter((p) => p && (p.type === 'text' || (p.type == null && typeof p.text === 'string')))
    .map((p) => String(p.text ?? ''))
    .join('')
    .trim()
}

function explicitApiKey(config = {}) {
  const direct = String(config.apiKey || '').trim()
  if (direct) return direct
  for (const name of ['HIPPO_API_KEY', 'DEEPSEEK_API_KEY']) {
    const v = String(process.env[name] || '').trim()
    if (v) return v
  }
  return ''
}

/** 仅检查显式配置、环境变量和海马体配置，不解析 DSH 凭据文件。 */
export function resolveApiKey(config = {}) {
  const explicit = explicitApiKey(config)
  if (explicit) return explicit
  try {
    const dir = config.dbPath ? dirname(expandUser(config.dbPath)) : join(homedir(), '.hippo')
    return readConfig(join(dir, 'config.yaml')).deepseek?.api_key?.trim() || ''
  } catch {
    /* 没有就继续 */
  }
  return ''
}

/** 使用 DSH 官方凭据服务，尊重其当前 DSH_HOME 与凭据存储方式。 */
export async function resolveHostApiKey(ctx, config = {}) {
  const explicit = explicitApiKey(config)
  if (explicit) return explicit
  try {
    const credentials = ctx.get?.('credentials')
    const found = await credentials?.resolve?.('DEEPSEEK_API_KEY')
    if (typeof found?.value === 'string' && found.value.trim()) return found.value.trim()
  } catch {
    // 凭据不可用时继续尝试海马体自己的配置。
  }
  return resolveApiKey(config)
}

// The DSH kernel gates its background worker on HIPPO_EXTRACT_API_KEY,
// not extract.enabled. Do not pass a key to a disabled worker, or forward
// a host credential to a different provider chosen in the settings UI.
export async function extractionSettings(ctx, config, configPath, env = process.env) {
  let file
  try {
    file = readConfig(configPath)
  } catch {
    return { enabled: false, key: '', reason: '配置文件读取失败，请检查 config.yaml' }
  }
  const local = file.xujie?.economy !== false
  const setting = env.HIPPO_EXTRACT__ENABLED ?? file.extract?.enabled ?? true
  if (!['1', 'true', 'yes', 'on'].includes(String(setting).toLowerCase())) {
    return { enabled: false, local, key: '', reason: '后台记忆抽取已关闭' }
  }
  if (local) return { enabled: true, local: true, key: '', reason: '省钱模式自动在本机整理记忆，无需付费抽取' }
  const base = env.HIPPO_DEEPSEEK__BASE_URL || env.HIPPO_UPSTREAM__BASE_URL ||
    file.deepseek?.base_url || 'https://api.deepseek.com'
  let official = false
  try { official = new URL(base).origin === 'https://api.deepseek.com' } catch {
    return { enabled: false, key: '', reason: '上游 Base URL 无效' }
  }
  const localKey = String(env.HIPPO_DEEPSEEK__API_KEY || file.deepseek?.api_key || '').trim()
  const key = String(config.apiKey || '').trim() || localKey ||
    (official ? await resolveHostApiKey(ctx, config) : '')
  return { enabled: true, key, reason: key ? '' : '未配置当前上游的抽取 Key，仅保留本地原文' }
}

/** 插件托管的隔离依赖目录（默认 ~/.hippo/pylibs，升级插件不丢失）。 */
export function managedPylibsDir(dbPath = '') {
  const baseDir = dbPath ? dirname(expandUser(String(dbPath))) : join(homedir(), '.hippo')
  return join(baseDir, 'pylibs')
}

/** 构造带托管 PYTHONPATH 的子进程环境变量。 */
export function buildPythonEnv(baseEnv = process.env, pylibsDir = '') {
  const env = {
    ...baseEnv,
    PYTHONIOENCODING: 'utf-8',
    HIPPO_LOG: 'off',
  }
  if (pylibsDir && existsSync(pylibsDir)) {
    env.PYTHONPATH = env.PYTHONPATH
      ? `${pylibsDir}${delimiter}${env.PYTHONPATH}`
      : pylibsDir
  }
  const offline = offlineRoot(pylibsDir)
  if (offline) {
    env.PYTHONPATH = [join(offline, 'pylibs'), env.PYTHONPATH].filter(Boolean).join(delimiter)
    if (!env.XUJIE_MODEL_DIR && !existsSync(join(dirname(pylibsDir), 'semantic', 'bge'))) {
      env.XUJIE_MODEL_DIR = join(offline, 'semantic', 'bge')
    }
  }
  return env
}

/** 找所有 DSH 自带 python（本机已装 DSH 时直接复用）。 */
export function findDshPythons() {
  const out = []
  const base = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'dsh-runtimes')
  if (!existsSync(base)) return out
  try {
    for (const dir of readdirSync(base)) {
      const win = join(base, dir, 'dependencies', 'python', 'python.exe')
      if (existsSync(win)) out.push(win)
      const posix = join(base, dir, 'dependencies', 'python', 'bin', 'python3')
      if (existsSync(posix)) out.push(posix)
    }
  } catch {
    /* ignore */
  }
  return out
}

/** 兼容旧 API：返回第一个找到的 DSH 自带 python。 */
export function findDshPython() {
  return findDshPythons()[0] || ''
}

/** 查找常见用户级 Windows Python 安装路径（如 %LOCALAPPDATA%\Programs\Python）。 */
function findWindowsUserPythons() {
  if (process.platform !== 'win32') return []
  const out = []
  const localApp = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
  const pyBase = join(localApp, 'Programs', 'Python')
  if (existsSync(pyBase)) {
    try {
      const dirs = readdirSync(pyBase).sort().reverse()
      for (const dir of dirs) {
        const exe = join(pyBase, dir, 'python.exe')
        if (existsSync(exe)) out.push(exe)
      }
    } catch {
      /* ignore */
    }
  }
  return out
}

/** 按优先级收集所有候选 Python 解释器（去重）。 */
export function listCandidatePythons(config = {}, packageRoot = '', dbPath = '') {
  const candidates = []
  const push = (p) => {
    const v = String(p || '').trim()
    if (v && !candidates.includes(v)) candidates.push(v)
  }

  const explicit = String(config.pythonPath || process.env.HIPPO_PYTHON || '').trim()
  if (explicit) push(expandUser(explicit))

  const hippoDir = dbPath ? dirname(expandUser(String(dbPath))) : join(homedir(), '.hippo')
  const venvPy = process.platform === 'win32'
    ? join(hippoDir, 'venv', 'Scripts', 'python.exe')
    : join(hippoDir, 'venv', 'bin', 'python3')
  if (existsSync(venvPy)) push(venvPy)

  if (packageRoot) {
    const platformDir = `${process.platform}-${process.arch}`
    const bundled = process.platform === 'win32'
      ? join(packageRoot, 'runtime', platformDir, 'python.exe')
      : join(packageRoot, 'runtime', platformDir, 'python3')
    if (existsSync(bundled)) push(bundled)
  }

  for (const p of findDshPythons()) push(p)
  for (const p of findWindowsUserPythons()) push(p)

  if (process.platform === 'win32') {
    // WindowsApps 中可能只有打开商店的执行别名，不能拿来反复启动。
    for (const dir of (process.env.PATH || '').split(delimiter)) {
      if (!dir || /[\\/]WindowsApps[\\/]?$/i.test(dir)) continue
      for (const exe of ['python.exe', 'python3.exe']) {
        const path = join(dir.replace(/^"|"$/g, ''), exe)
        if (existsSync(path)) push(path)
      }
    }
    const uv = process.env.UV_PYTHON_INSTALL_DIR || join(process.env.APPDATA || homedir(), 'uv', 'python')
    try {
      for (const sub of readdirSync(uv).sort().reverse()) {
        const py = join(uv, sub, 'python.exe')
        if (existsSync(py)) push(py)
      }
    } catch { /* 未安装 uv */ }
  } else {
    push('python3')
    push('python')
  }
  return candidates
}

/** 检查当前 Python 环境是否能正常执行。 */
export function pythonRunnable(python, env = process.env) {
  if (!python) return false
  try {
    const res = spawnSync(python, ['-c', 'import sys; sys.exit(sys.version_info < (3, 11))'], {
      env,
      stdio: 'ignore',
      timeout: 5000,
      windowsHide: true,
    })
    return res.status === 0
  } catch {
    return false
  }
}

/** 检查当前 Python 环境是否已安装 hippo-proxy 内核（含 yaml 依赖）。 */
export function hasHippoKernel(python, env = process.env) {
  if (!python) return false
  try {
    const res = spawnSync(python, ['-c', 'import sys; sys.version_info >= (3, 11) or sys.exit(1); import yaml, hippo.dsh_kernel'], {
      env,
      stdio: 'ignore',
      timeout: 8000,
      windowsHide: true,
    })
    return res.status === 0
  } catch {
    return false
  }
}

/** 检查 Python 是否带 pip（用于一键安装 hippo-proxy）。 */
export function hasPip(python, env = process.env) {
  if (!python) return false
  try {
    const res = spawnSync(python, ['-m', 'pip', '--version'], {
      env,
      stdio: 'ignore',
      timeout: 8000,
      windowsHide: true,
    })
    return res.status === 0
  } catch {
    return false
  }
}

/**
 * 智能解析 Python：
 * 1. 先找已安装 hippo-proxy（含托管 ~/.hippo/pylibs）的解释器，避免卡死在裸 DSH Python；
 * 2. 若都还没装，优先返回带 pip 且可运行的解释器，方便一键安装内核；
 * 3. 最后兜底返回首个存在的解释器或默认命令名。
 */
export function resolvePython(config = {}, packageRoot = '', options = {}) {
  const dbPath = options.dbPath || config.dbPath || ''
  const pylibs = options.pylibsDir || managedPylibsDir(dbPath)
  const env = buildPythonEnv(options.env || process.env, pylibs)
  const candidates = listCandidatePythons(config, packageRoot, dbPath)

  for (const py of candidates) {
    if (hasHippoKernel(py, env)) return py
  }
  for (const py of candidates) {
    if (hasPip(py, env)) return py
  }
  for (const py of candidates) {
    if (pythonRunnable(py, env)) return py
  }
  return candidates[0] || (process.platform === 'win32' ? 'python.exe' : 'python3')
}

// Production probes must never block DSH's event loop. A cold FastAPI
// import can take seconds, especially with a managed Python on Windows.
function probe(python, env) {
  const code = [
    'import sys, importlib.util',
    'if sys.version_info < (3, 11): sys.exit(1)',
    'try: import yaml, hippo.dsh_kernel',
    'except Exception: sys.exit(2 if importlib.util.find_spec("pip") else 3)',
  ].join('\n')
  return new Promise(resolve => {
    const child = spawn(python, ['-c', code], { env, stdio: 'ignore', windowsHide: true, timeout: 8000 })
    child.once('error', () => resolve(1))
    child.once('close', status => resolve(status))
  })
}

export function createPythonResolver(config, packageRoot, dbPath, check = probe) {
  const pylibsDir = managedPylibsDir(dbPath)
  let cached, pending, expires = 0
  async function discover() {
    let pip = '', runnable = ''
    for (const py of listCandidatePythons(config, packageRoot, dbPath)) {
      await prepareOffline(py, pylibsDir)
      const status = await check(py, buildPythonEnv(process.env, pylibsDir))
      if (status === 0) return { python: py, installed: true }
      if (status === 2) pip ||= py
      if (status === 3) runnable ||= py
    }
    return { python: pip || runnable, installed: false }
  }
  return function resolve(force = false) {
    if (pending) return pending
    if (!force && cached && Date.now() < expires) return Promise.resolve(cached)
    pending = discover().then(value => {
      cached = value
      expires = Date.now() + (value.installed ? 300_000 : 30_000)
      return value
    }).finally(() => { pending = null })
    return pending
  }
}

/** 端口 p 在 127.0.0.1 上能不能绑定（内核只绑本地回环）。 */
export function portFree(p) {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.unref()
    let done = false
    probe.once('error', () => {
      if (!done) { done = true; resolve(false) }
    })
    probe.listen({ host: '127.0.0.1', port: p, exclusive: true }, () => {
      probe.close(() => { if (!done) { done = true; resolve(true) } })
    })
  })
}

export async function pickPort(preferred, span = 20) {
  const base = Number(preferred) > 0 ? Math.trunc(Number(preferred)) : DEFAULT_PORT
  for (let i = 0; i < span; i++) {
    const candidate = base + i
    if (candidate > 65535) break
    if (await portFree(candidate)) return candidate
  }
  for (let i = 0; i < span; i++) {
    const candidate = 20_000 + Math.floor(Math.random() * 40_000)
    if (await portFree(candidate)) return candidate
  }
  return 0
}

export async function withRetry(fn, { attempts = 2, delayMs = 120 } = {}) {
  let last
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn()
    } catch (error) {
      last = error
      const aborted = error?.name === 'AbortError'
      if (aborted || error?.permanent || i === attempts - 1) break
      await sleep(delayMs)
    }
  }
  throw last
}

export function createTurnQueue({
  send, delayMs = 2000, max = 100, timer = setTimeout,
  initial = [], onAdd = () => {}, onRemove = () => {}, onDrop = () => {},
} = {}) {
  const pending = initial.slice(-max)
  let timerId = null
  let flushing = null
  let closed = false

  function schedule() {
    if (timerId || closed) return
    timerId = timer(() => {
      timerId = null
      void flush()
    }, delayMs)
    timerId?.unref?.()
  }

  async function drain() {
    while (!closed && pending.length) {
      const item = pending[0]
      try {
        await send(item)
      } catch (error) {
        if (!error?.permanent) {
          schedule()
          return
        }
        onDrop(item, error)
      }
      // A concurrent push may have evicted this entry while send was in flight.
      if (pending[0] === item) onRemove(pending.shift())
    }
  }

  function flush() {
    if (flushing) return flushing
    if (closed || !pending.length) return Promise.resolve()
    flushing = drain().finally(() => { flushing = null })
    return flushing
  }

  return {
    push(item) {
      if (closed) return
      const overflow = pending.length >= max
      if (overflow) onDrop(pending.shift())
      pending.push(item)
      if (overflow) onRemove()
      else onAdd(item)
      schedule()
    },
    items: () => [...pending],
    flush,
    stop() {
      closed = true
      if (timerId) clearTimeout(timerId)
      return flushing
    },
    get size() { return pending.length },
  }
}
