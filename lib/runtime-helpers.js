import { spawnSync } from 'node:child_process'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'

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
  return String(session.id ?? session.sessionId ?? session.key ?? 'main')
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
    const text = readFileSync(join(homedir(), '.hippo', 'config.yaml'), 'utf8')
    const m = text.match(/api_key:\s*["']?([^\s"'#]+)/)
    if (m?.[1]) return m[1]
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

/** 优先配置 → 环境变量 → Release 下载的 runtime → DSH 自带 runtime → PATH。 */
export function resolvePython(config = {}, packageRoot = '') {
  const explicit = String(config.pythonPath || process.env.HIPPO_PYTHON || '').trim()
  if (explicit && existsSync(explicit)) return explicit
  if (packageRoot) {
    const platformDir = `${process.platform}-${process.arch}`
    const bundled = process.platform === 'win32'
      ? join(packageRoot, 'runtime', platformDir, 'python.exe')
      : join(packageRoot, 'runtime', platformDir, 'python3')
    if (existsSync(bundled)) return bundled
  }
  const dshRuntime = findDshPython()
  if (dshRuntime) return dshRuntime
  return process.platform === 'win32' ? 'python.exe' : 'python3'
}

/** 找 DSH 自带 python（本机已装 DSH 时直接复用）。 */
export function findDshPython() {
  const base = join(homedir(), '.dsh', 'dsh-runtimes')
  if (!existsSync(base)) return ''
  try {
    for (const dir of readdirSync(base)) {
      const win = join(base, dir, 'dependencies', 'python', 'python.exe')
      if (existsSync(win)) return win
      const posix = join(base, dir, 'dependencies', 'python', 'bin', 'python3')
      if (existsSync(posix)) return posix
    }
  } catch {
    /* ignore */
  }
  return ''
}

/** 检查当前 Python 环境是否已安装 hippo-proxy 内核。 */
export function hasHippoKernel(python, env = process.env) {
  const res = spawnSync(python, ['-c', 'import hippo.dsh_kernel'], { env, stdio: 'ignore' })
  return res.status === 0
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
      if (aborted || i === attempts - 1) break
      await sleep(delayMs)
    }
  }
  throw last
}

export function createTurnQueue({
  send, delayMs = 2000, max = 100, timer = setTimeout,
  initial = [], onAdd = () => {}, onRemove = () => {},
} = {}) {
  const pending = [...initial]
  let timerId = null
  let flushing = false

  function schedule() {
    if (timerId) return
    timerId = timer(() => {
      timerId = null
      void flush()
    }, delayMs)
    timerId?.unref?.()
  }

  async function flush() {
    if (flushing || !pending.length) return
    flushing = true
    try {
      while (pending.length) {
        try {
          await send(pending[0])
        } catch {
          schedule()
          return
        }
        onRemove(pending.shift())
      }
    } finally {
      flushing = false
    }
  }

  return {
    push(item) {
      if (pending.length >= max) pending.shift()
      pending.push(item)
      onAdd(item)
      schedule()
    },
    items() {
      return [...pending]
    },
    flush,
    get size() {
      return pending.length
    },
  }
}
