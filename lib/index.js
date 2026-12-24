/**
 * 叙界记忆 · DSH 宿主桥接层（依赖上游 hippo-proxy 内核）
 *
 * 装上即用：
 *   1. 拉起上游 hippo-proxy 提供的本地 Python 内核（hippo.dsh_kernel，库在 ~/.hippo/mem.db）
 *   2. 订阅 session/event：用户 / 助手每轮写入库
 *   3. systemPrompt.section 注入本会话的记忆文本
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdminDispatcher } from './admin-service.js'
import { registerBoardRoutes } from './board-routes.js'
import { appendPending, loadPending, rewritePending } from './pending-store.js'
import { QQRuntime } from './qq/runtime.js'
import { QQTransport } from './qq/transport.js'
import { createQQBridge } from './qq/bridge.js'
import { QQBudgetLedger } from './qq/budget-ledger.js'
import {
  buildPythonEnv, createTurnQueue, expandUser, extractText, findDshPython, hasHippoKernel,
  managedPylibsDir, pickPort, portFree, resolveApiKey, resolveHostApiKey,
  resolvePython as _resolvePython, sessionKey, sleep, withRetry,
} from './runtime-helpers.js'

export const name = 'dsh-plugin-xujie-memory'
export const inject = ['systemPrompt']

const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const PLUGIN_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')).version || '1.2.1'
  } catch {
    return '1.2.1'
  }
})()
const DEFAULT_PORT = 8766
const HEALTH_WAIT_MS = 12_000
const HEALTH_TIMEOUT_MS = 800
const TURN_TIMEOUT_MS = 3_000
const ASSEMBLE_TIMEOUT_MS = 2_500
const TOOL_TIMEOUT_MS = 3_000
const ROTATE_BYTES = 1_000_000

const resolvePython = (config = {}, options = {}) => _resolvePython(config, PACKAGE_ROOT, options)

export function apply(ctx, config = {}) {
  const log = (...a) => safeLog('info', a)
  const warn = (...a) => safeLog('warn', a)

  function safeLog(level, parts) {
    const line = `[hippo] ${parts.join(' ')}`
    try {
      if (level === 'warn') ctx.logger?.warn?.(line)
      else ctx.logger?.info?.(line)
    } catch {
      /* 宿主 logger 不在也不影响 */
    }
  }

  const dbPath = expandUser(String(config.dbPath || join(homedir(), '.hippo', 'mem.db')))
  const configPath = join(dirname(dbPath), 'config.yaml')
  const pylibsDir = managedPylibsDir(dbPath)
  let port = Number(config.port || DEFAULT_PORT)
  let endpoint = `http://127.0.0.1:${port}`
  let portLocked = Number(config.port) > 0
  let failures = 0
  let retryTimer = null
  let apiKey = ''
  let python = resolvePython(config, { dbPath, pylibsDir })

  let child = null
  let starting = null
  let instanceId = ''
  let stopped = false
  let ready = false

  const lastText = new Map()
  const inflightWrite = new Map()
  const inflightAssembly = new Map()
  const identities = new Map()

  function refreshPython() {
    python = resolvePython(config, { dbPath, pylibsDir })
    return python
  }

  function kernelLogPath() {
    return join(dirname(dbPath), 'kernel.log')
  }

  function rotateKernelLog() {
    try {
      const p = kernelLogPath()
      if (!existsSync(p)) return
      if (statSync(p).size > ROTATE_BYTES) renameSync(p, `${p}.1`)
    } catch {
      /* 轮转失败不影响主流程 */
    }
  }

  function appendKernelLog(text) {
    try {
      mkdirSync(dirname(dbPath), { recursive: true })
      appendFileSync(kernelLogPath(), text, 'utf8')
    } catch {
      /* 写不进去也不影响 */
    }
  }

  async function startKernel() {
    refreshPython()
    if (!python) {
      warn('没有可用的 Python，插件降级为不记忆（请安装 hippo-proxy 或配置 runtime）')
      return
    }
    const env = buildPythonEnv(process.env, pylibsDir)
    if (!hasHippoKernel(python, env)) {
      warn(`Python 环境缺少 hippo-proxy 内核（${python}），可在【海马体记忆】设置页一键安装`)
      return
    }
    apiKey = await resolveHostApiKey(ctx, config)
    if (stopped) return
    rotateKernelLog()
    if (!portLocked || failures > 0) {
      const picked = await pickPort(port)
      if (picked === 0) {
        warn('找不到空闲端口，记忆内核暂时不启动（会在后台重试）')
        failures += 1
        scheduleRetry()
        return
      }
      if (picked !== port) {
        if (portLocked) warn(`端口 ${port} 被占用，改用 ${picked}`)
        port = picked
        endpoint = `http://127.0.0.1:${port}`
      }
    }
    const args = [
      '-m', 'hippo.dsh_kernel',
      '--db', dbPath,
      '--port', String(port),
      '--parent-pid', String(process.pid),
    ]
    if (existsSync(configPath)) {
      args.push('--config', configPath)
    }
    instanceId = randomUUID()
    env.HIPPO_EXTRACT_API_KEY = apiKey
    env.HIPPO_KERNEL_INSTANCE = instanceId
    appendKernelLog(`\n[${new Date().toISOString()}] spawn ${python} ${args.join(' ')}\n`)
    try {
      child = spawn(python, args, { cwd: PACKAGE_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      const spawned = child
      child.stdout?.on('data', (b) => appendKernelLog(String(b)))
      child.stderr?.on('data', (b) => appendKernelLog(String(b)))
      child.on('error', () => {
        warn('无法启动记忆内核，请检查 Python 路径与 hippo-proxy 安装')
        if (child === spawned) {
          child = null
          ready = false
          if (!stopped) {
            failures += 1
            scheduleRetry()
          }
        }
      })
      child.on('exit', (code) => {
        appendKernelLog(`[${new Date().toISOString()}] kernel exit ${code}\n`)
        if (child !== spawned) return
        ready = false
        if (stopped) return
        child = null
        failures += 1
        scheduleRetry()
      })
      await waitReady()
    } catch (error) {
      warn(`内核拉起失败：${error instanceof Error ? error.message : String(error)}`)
      failures += 1
      scheduleRetry()
    }
  }

  function scheduleRetry() {
    if (stopped || retryTimer) return
    const delay = Math.min(1500 * 2 ** Math.min(Math.max(failures, 1) - 1, 5), 30_000)
    if (failures === 6) {
      warn(`记忆内核连续 ${failures} 次没起来，改为每 30 秒重试一次（不再反复重拉）：${kernelLogPath()}`)
    }
    retryTimer = setTimeout(() => {
      retryTimer = null
      if (!stopped) void ensureReady()
    }, delay)
    retryTimer.unref?.()
  }

  function stopKernel() {
    if (!child) return
    const prev = child
    child = null
    ready = false
    try {
      prev.kill()
    } catch {
      /* 已退出 */
    }
  }

  async function restartKernel() {
    if (stopped) return false
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
    stopKernel()
    failures = 0
    await sleep(180)
    return ensureReady()
  }

  async function waitReady() {
    const deadline = Date.now() + HEALTH_WAIT_MS
    while (!stopped && Date.now() < deadline) {
      if (child === null) return
      try {
        const res = await fetchJson('/health', undefined, HEALTH_TIMEOUT_MS)
        if (res?.ok && res.instance === instanceId) {
          ready = true
          failures = 0
          log(`内核就绪 ${endpoint}，库 ${dbPath}`)
          return
        }
      } catch {
        /* 还没起来 */
      }
      await sleep(250)
    }
    if (child !== null) warn(`内核 ${HEALTH_WAIT_MS}ms 内未就绪：${kernelLogPath()}`)
  }

  ensureReady()
    .then((ok) => { if (ok && turnQueue.size) void turnQueue.flush() })
    .catch(() => {})

  async function ensureReady() {
    if (stopped) return false
    if (ready && child) return true
    if (!child) {
      if (!starting) starting = startKernel().finally(() => { starting = null })
      await starting
    } else await waitReady()
    return ready
  }

  async function fetchJson(path, body, timeoutMs) {
    return withRetry(() => fetchJsonOnce(path, body, timeoutMs))
  }

  async function fetchJsonOnce(path, body, timeoutMs) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(`${endpoint}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } finally {
      clearTimeout(timer)
    }
  }

  async function fetchTextOnce(path, timeoutMs) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(`${endpoint}${path}`, { signal: controller.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.text()
    } finally {
      clearTimeout(timer)
    }
  }

  const pendingFile = join(dirname(dbPath), 'pending-turns.jsonl')
  const turnQueue = createTurnQueue({
    send: (item) => fetchJson('/event', item, TURN_TIMEOUT_MS),
    initial: loadPending(pendingFile),
    onAdd: (item) => appendPending(pendingFile, item),
    onRemove: () => rewritePending(pendingFile, turnQueue.items()),
  })

  async function remember(session, role, text) {
    if (!text) return
    try {
      if (!(await ensureReady())) return
      await fetchJson('/event', { session, role, text }, TURN_TIMEOUT_MS)
    } catch (error) {
      warn(`写记忆失败，进重试队列（不影响对话）：${error instanceof Error ? error.message : String(error)}`)
      turnQueue.push({ session, role, text })
    }
  }

  function assemble(session, userText) {
    if (!ready) return Promise.resolve('')
    return fetchJson('/assemble', { session, text: userText }, ASSEMBLE_TIMEOUT_MS)
      .then((res) => {
        const text = res?.ok ? String(res.text || '') : ''
        if (text) lastText.set(session, text)
        else lastText.delete(session)
        return text
      })
      .catch(() => lastText.get(session) || '')
  }

  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    const kind = message?.source?.kind
    if (typeof kind === 'string' && kind !== 'user') return
    const text = extractText(message)
    if (!text) return
    const key = sessionKey(agent?.session || agent?.id)
    const job = ensureReady().then(ok => ok ? assemble(key, text) : '').catch(() => '')
    inflightAssembly.set(key, job)
    job.finally(() => { if (inflightAssembly.get(key) === job) inflightAssembly.delete(key) })
  })

  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    const result = await next()
    const subject = context?.agent?.session || context?.agent?.id
    if (!subject) return result
    const key = sessionKey(subject)
    const job = inflightAssembly.get(key)
    if (job) await Promise.race([job, sleep(3000)])
    const text = lastText.get(key) || ''
    return {
      ...result,
      sections: result.sections.map(section => section.name === 'hippocampus-deepseek'
        ? { ...section, text, interpolate: false } : section),
    }
  })

  async function proxyKernel({ method = 'GET', path, bodyText } = {}) {
    if (!(await ensureReady())) throw new Error('kernel unavailable')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15_000)
    try {
      const headers = {}
      if (bodyText !== undefined && method !== 'GET' && method !== 'DELETE') {
        headers['content-type'] = 'application/json'
      }
      const res = await fetch(`${endpoint}${path}`, {
        method,
        headers,
        body: method === 'GET' || method === 'DELETE' ? undefined : bodyText,
        signal: controller.signal,
      })
      return {
        status: res.status,
        contentType: res.headers.get('content-type') || 'application/json; charset=utf-8',
        bodyText: await res.text(),
      }
    } finally {
      clearTimeout(timer)
    }
  }

  const adminDispatch = createAdminDispatcher({
    getPython: refreshPython,
    dbPath,
    configPath,
    config,
    packageRoot: PACKAGE_ROOT,
    getRuntimeInfo: () => {
      const py = refreshPython()
      const env = buildPythonEnv(process.env, pylibsDir)
      return {
        pluginVersion: PLUGIN_VERSION,
        ready,
        port,
        dbPath,
        configPath,
        pylibsDir,
        kernelInstalled: hasHippoKernel(py, env),
        extractConfigured: Boolean(apiKey),
        python: py || '',
      }
    },
    restartKernel,
    extractNow: async (params = {}) => {
      if (!(await ensureReady())) return { ok: false, error: '记忆内核暂不可用' }
      const session = typeof params.session === 'string' ? params.session.trim() : ''
      const force = params.force !== false
      const qs = new URLSearchParams({ force: force ? 'true' : 'false' })
      if (session) qs.set('session', session)
      try {
        return await fetchJson(`/extract?${qs.toString()}`, {}, 10_000)
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : '触发抽取失败' }
      }
    },
  })

  ctx.inject(['connection'], (boardCtx) => {
    boardCtx.effect(() => registerBoardRoutes(boardCtx.connection, {
      boardPath: join(PACKAGE_ROOT, 'docs', 'dashboard.html'),
      fetchBoard: async () => {
        if (!(await ensureReady())) throw new Error('kernel unavailable')
        return fetchTextOnce('/board', TURN_TIMEOUT_MS)
      },
      load: async () => {
        if (!(await ensureReady())) throw new Error('kernel unavailable')
        return fetchJson('/board/data', undefined, TURN_TIMEOUT_MS)
      },
      proxyKernel,
      admin: adminDispatch,
    }), 'hippocampus-deepseek: board routes')
  })

  ctx.inject(['systemPrompt'], (prompted) => {
    const service = prompted.get?.('systemPrompt')
    if (!service || typeof service.section !== 'function') {
      warn('宿主没有 systemPrompt.section，本版本不注入（写记忆照常）')
      return
    }
    service.section({
      name: 'hippocampus-deepseek',
      order: 150,
      interpolate: false,
      text: (assembleCtx) => {
        const key = sessionKey(assembleCtx?.agent?.session)
        return lastText.get(key) || ''
      },
    })
  })

  ctx.on('session/event', (session, event) => {
    const type = event?.type
    if (type !== 'user/message' && type !== 'assistant/message') return
    const data = event?.data
    const kind = data?.source?.kind
    if (typeof kind === 'string' && kind !== 'user') return

    const text = extractText(data)
    if (!text) return
    const key = sessionKey(session)
    const role = type === 'user/message' ? 'user' : 'assistant'

    const prev = inflightWrite.get(key) || Promise.resolve()
    const job = prev.then(() => remember(key, role, text))
    inflightWrite.set(key, job)
    job.finally(() => {
      if (inflightWrite.get(key) === job) inflightWrite.delete(key)
    })
  })

  ctx.inject(['agents', 'llm'], (qqCtx) => {
    qqCtx.effect(() => {
      const bridge = createQQBridge({
        identities,
        ensureReady,
        fetchJson,
        timeoutMs: TURN_TIMEOUT_MS,
        log,
        warn,
        createRuntime: async (qq, { identities: ids }) => {
          let createUserMessage
          try {
            ({ createUserMessage } = await import('@deepseek-ai/dsh-llm'))
          } catch {
            throw new Error('DSH 未提供 llm 消息构造器，QQ 桥接不可用')
          }
          const ledger = new QQBudgetLedger((path, body) => fetchJson(path, body, TOOL_TIMEOUT_MS))
          return new QQRuntime({
            ctx: qqCtx, config: qq, ledger, identities: ids,
            transport: new QQTransport(qq.httpUrl, qq.accessToken || ''),
            makeMessage: (text, source) => createUserMessage({
              content: [{ type: 'text', text }], source: { kind: source },
            }),
            onError: (error) => warn(`QQ 桥接：${error instanceof Error ? error.message : '操作失败'}`),
          })
        },
      })
      bridge.start()
      return () => { void bridge.dispose() }
    }, 'hippocampus-deepseek: qq bridge')
  })

  ctx.effect(() => {
    void ensureReady()
    const timer = setInterval(() => {
      if (stopped) return
      if (!child) void ensureReady()
    }, 10_000)
    timer.unref?.()
    return async () => {
      clearInterval(timer)
      if (retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      await Promise.allSettled([...inflightWrite.values()])
      if (ready && child) {
        try { await fetchJson('/drain', {}, 32_000) } catch { /* pending turns remain in SQLite */ }
      }
      stopped = true
      stopKernel()
    }
  }, 'hippocampus-deepseek: kernel lifecycle')

  log(`已挂载（库 ${dbPath}，端口 ${port}）`)
}

export {
  createTurnQueue, expandUser, extractText, findDshPython,
  pickPort, portFree, resolveApiKey, resolveHostApiKey,
  sessionKey, sleep, withRetry,
}
export { resolvePython }

export const __test = {
  PACKAGE_ROOT,
  sleep,
  expandUser,
  sessionKey,
  extractText,
  resolveApiKey,
  resolveHostApiKey,
  resolvePython,
  findDshPython,
  portFree,
  pickPort,
  withRetry,
  createTurnQueue,
}
