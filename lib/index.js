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
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdminDispatcher } from './admin-service.js'
import { boardSnapshot, registerBoardRoutes } from './board-routes.js'
import { redact, redactExport, redactParams } from './privacy.js'
import { openPendingStore } from './pending-store.js'
import { QQRuntime } from './qq/runtime.js'
import { QQTransport } from './qq/transport.js'
import { createQQBridge } from './qq/bridge.js'
import { QQBudgetLedger } from './qq/budget-ledger.js'
import {
  buildPythonEnv, createPythonResolver, createTurnQueue, expandUser, extractionSettings, extractText, findDshPython,
  managedPylibsDir, pickPort, portFree, resolveApiKey, resolveHostApiKey,
  resolvePython as _resolvePython, sessionKey, sleep, withRetry,
} from './runtime-helpers.js'

export const name = 'dsh-plugin-xujie-memory'
export const inject = ['systemPrompt']

const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const PLUGIN_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8')).version || '2.0.1'
  } catch {
    return '2.0.1'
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
    const line = redact(`[hippo] ${parts.join(' ')}`)
    try {
      if (level === 'warn') ctx.logger?.warn?.(line)
      else ctx.logger?.info?.(line)
    } catch {
      /* 宿主 logger 不在也不影响 */
    }
  }

  const dbPath = resolve(expandUser(String(config.dbPath || join(homedir(), '.hippo', 'mem.db'))))
  const configPath = join(dirname(dbPath), 'config.yaml')
  const pylibsDir = managedPylibsDir(dbPath)
  const portLocked = Number.isInteger(Number(config.port)) && Number(config.port) > 0 && Number(config.port) <= 65535
  let port = portLocked ? Number(config.port) : DEFAULT_PORT
  let endpoint = `http://127.0.0.1:${port}`
  let failures = 0
  let retryTimer = null
  let apiKey = ''
  let extraction = {}
  const discover = createPythonResolver(config, PACKAGE_ROOT, dbPath)
  let runtime = { python: '', installed: false }
  let enabled = config.autoStart !== false
  let restarting = null
  let generation = 0
  let closing = false

  let child = null
  let starting = null
  let instanceId = ''
  let stopped = false
  let ready = false

  const lastText = new Map()
  const receipts = new Map()
  const reporting = new Set()
  const delivered = new Map()
  const inflightAssembly = new Map()
  const identities = new Map()

  async function refreshPython(force = false) {
    runtime = await discover(force)
    return runtime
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
      appendFileSync(kernelLogPath(), redact(text), { encoding: 'utf8', mode: 0o600 })
    } catch {
      /* 写不进去也不影响 */
    }
  }

  async function startKernel() {
    const { python, installed } = await refreshPython()
    if (stopped || closing) return
    if (!installed) {
      if (!failures) warn(python ? '缺少 hippo-proxy，请在【海马体记忆】设置页安装' : '未找到 Python 3.11+，请检查 pythonPath')
      failures++
      scheduleRetry()
      return
    }
    const env = buildPythonEnv(process.env, pylibsDir)
    extraction = await extractionSettings(ctx, { ...config, dbPath }, configPath)
    apiKey = extraction.key
    if (stopped || closing) return
    rotateKernelLog()
    if (portLocked && !(await portFree(port))) {
      warn(`指定端口 ${port} 已被占用，请释放该端口或把 port 设为 0`)
      failures++
      scheduleRetry()
      return
    }
    if (!portLocked) {
      const picked = await pickPort(port)
      if (picked === 0) {
        warn('找不到空闲端口，记忆内核暂时不启动（会在后台重试）')
        failures += 1
        scheduleRetry()
        return
      }
      if (picked !== port) {
        port = picked
        endpoint = `http://127.0.0.1:${port}`
      }
    }
    if (stopped || closing) return
    const args = [
      join(PACKAGE_ROOT, 'lib', 'xujie_kernel.py'),
      '--db', dbPath,
      '--port', String(port),
      '--config', configPath,
      '--parent-pid', String(process.pid),
    ]
    instanceId = randomUUID()
    env.HIPPO_EXTRACT_API_KEY = apiKey
    env.HIPPO_KERNEL_INSTANCE = instanceId
    appendKernelLog(`\n[${new Date().toISOString()}] start local kernel\n`)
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
        apiKey = ''
        invalidatePrompt()
        if (stopped) return
        child = null
        failures += 1
        scheduleRetry()
      })
      await waitReady(spawned)
    } catch (error) {
      warn(`内核拉起失败：${error instanceof Error ? error.message : String(error)}`)
      failures += 1
      scheduleRetry()
    }
  }

  function scheduleRetry() {
    if (stopped || closing || retryTimer) return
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

  function invalidatePrompt() {
    generation++
    inflightAssembly.clear()
    lastText.clear()
    receipts.clear()
    delivered.clear()
  }

  async function stopKernel() {
    const prev = child
    child = null
    ready = false
    apiKey = ''
    invalidatePrompt()
    if (!prev || prev.exitCode !== null || prev.signalCode) return
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 2000)
      prev.once('close', () => { clearTimeout(timer); resolve() })
      try { prev.kill() } catch { clearTimeout(timer); resolve() }
    })
  }

  function restartKernel() {
    if (stopped || closing) return Promise.resolve(false)
    if (restarting) return restarting
    enabled = true
    restarting = (async () => {
      await starting
      if (retryTimer) clearTimeout(retryTimer)
      retryTimer = null
      await stopKernel()
      failures = 0
      await refreshPython(true)
      if (closing || stopped) return false
      return launch()
    })().finally(() => { restarting = null })
    return restarting
  }

  async function waitReady(spawned) {
    const deadline = Date.now() + HEALTH_WAIT_MS
    while (!stopped && !closing && child === spawned && Date.now() < deadline) {
      try {
        const res = await fetchJsonOnce('/health', undefined, HEALTH_TIMEOUT_MS)
        if (child === spawned && res?.ok && res.instance === instanceId) {
          ready = true
          failures = 0
          log(`内核就绪 ${endpoint}，库 ${dbPath}`)
          return
        }
      } catch { /* booting */ }
      await sleep(200)
    }
    if (child === spawned && !closing) {
      warn(`内核 ${HEALTH_WAIT_MS}ms 内未就绪：${kernelLogPath()}`)
      await stopKernel()
      failures++
      scheduleRetry()
    }
  }

  function launch() {
    if (!starting) {
      starting = startKernel().then(() => {
        if (ready) void turnQueue.flush()
        return ready
      }).catch(error => {
        warn(`无法启动内核：${error.message}`)
        failures++
        scheduleRetry()
        return false
      }).finally(() => { starting = null })
    }
    return starting
  }

  async function ensureReady() {
    if (stopped || closing || !enabled) return false
    if (restarting) return restarting
    if (ready && child) return true
    if (retryTimer) return false
    return launch()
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
      if (!res.ok) {
        const permanent = [400, 413, 422].includes(res.status)
        throw Object.assign(new Error(`HTTP ${res.status}`), { permanent })
      }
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

  const pendingStore = openPendingStore(dbPath, warn)
  const savePending = () => pendingStore.save(turnQueue.items())
  const turnQueue = createTurnQueue({
    initial: pendingStore.initial,
    max: Math.max(100, pendingStore.initial.length),
    send: async ({ session, role, text, delivery }) => {
      if (!ready || !child) throw new Error('kernel offline')
      if (delivery && reporting.size) await Promise.allSettled([...reporting])
      const res = await fetchJson('/v2/event', { session, role, text, delivery }, TURN_TIMEOUT_MS)
      if (!res?.ok) throw new Error('kernel rejected turn')
    },
    onAdd: savePending,
    onRemove: savePending,
    onDrop: (_item, error) => warn(error
      ? `内核拒绝写入一条消息（${error.message}），已跳过`
      : '补写队列已满，淘汰最早一条消息'),
  })

  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    const kind = message?.source?.kind
    if (typeof kind === 'string' && kind !== 'user') return
    const subject = agent?.session || agent?.id
    if (!subject) return
    const key = sessionKey(subject)
    const text = redact(extractText(message))
    lastText.delete(key)
    receipts.delete(key)
    delivered.delete(key)
    const epoch = generation
    const job = (async () => {
      if (!text || !(await ensureReady())) return
      // Let the last response and any natural correction reach SQLite before
      // a follow-up searches for another answer. Never wait for a slow drain.
      if (turnQueue.size) await Promise.race([turnQueue.flush(), sleep(180)])
      const res = await fetchJsonOnce('/v2/assemble', { session: key, text }, ASSEMBLE_TIMEOUT_MS)
      if (!res?.ok || typeof res.text !== 'string' || generation !== epoch || inflightAssembly.get(key) !== job) return
      lastText.set(key, redact(res.text))
      if (res.receipt) receipts.set(key, res.receipt)
      if (lastText.size > 128) {
        const first = lastText.keys().next().value
        lastText.delete(first)
        receipts.delete(first)
        delivered.delete(first)
      }
    })().catch(() => {}).finally(() => {
      if (inflightAssembly.get(key) === job) inflightAssembly.delete(key)
    })
    inflightAssembly.set(key, job)
  })

  ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    const result = await next()
    const subject = context?.agent?.session || context?.session || context?.agent?.id
    if (!subject || !Array.isArray(result?.sections)) return result
    const key = sessionKey(subject)
    const job = inflightAssembly.get(key)
    if (job) {
      let timer
      try {
        await Promise.race([job, new Promise(resolve => { timer = setTimeout(resolve, ready ? 3000 : 4500) })])
      } finally { clearTimeout(timer) }
    }
    const text = lastText.get(key) || ''
    // A complete host prompt overrides all individual sections in DSH.
    if (result.sections.some(s => s.complete)) return result
    if (receipts.has(key) && result.sections.some(s => s.name === 'hippocampus-deepseek' && !s.retire)) {
      const receipt = receipts.get(key)
      receipts.delete(key)
      delivered.set(key, receipt.id)
      const job = fetchJson('/v2/receipt', receipt, TURN_TIMEOUT_MS)
        .catch(() => warn('本轮召回记录保存失败'))
        .finally(() => reporting.delete(job))
      reporting.add(job)
    }
    return {
      ...result,
      sections: result.sections.map(section => section.name === 'hippocampus-deepseek' && !section.retire
        ? { ...section, text, interpolate: false, replacement: '此前的旧事线索失效。' } : section),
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
      if (path.split('?')[0] === '/extract' && !apiKey) {
        return { status: 409, bodyText: JSON.stringify({ ok: false, error: extraction.reason }) }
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
    getRuntime: refreshPython,
    dbPath,
    configPath,
    config,
    packageRoot: PACKAGE_ROOT,
    getRuntimeInfo: () => {
      const { python, installed } = runtime
      return {
        pluginVersion: PLUGIN_VERSION,
        ready,
        port,
        dbPath,
        configPath,
        pylibsDir,
        kernelInstalled: installed,
        pendingTurns: turnQueue.size,
        autoStart: enabled,
        extractConfigured: Boolean(apiKey),
        extractEnabled: extraction.enabled,
        extractLocal: Boolean(extraction.local),
        extractReason: extraction.reason,
        python,
      }
    },
    restartKernel,
    extractNow: async (params = {}) => {
      if (!(await ensureReady())) return { ok: false, error: '记忆内核暂不可用' }
      if (!apiKey) return { ok: false, error: extraction.reason || '尚未配置抽取 Key' }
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
      fetchBoard: async () => {
        if (!(await ensureReady())) throw new Error('kernel unavailable')
        return fetchTextOnce('/board', TURN_TIMEOUT_MS)
      },
      load: async () => {
        if (!(await ensureReady())) throw new Error('kernel unavailable')
        return boardSnapshot(await fetchJson('/board/data', undefined, TURN_TIMEOUT_MS), extraction)
      },
      proxyKernel,
      admin: async (action, params) => {
        params = redactParams(action, params)
        let res
        if (['recall_test', 'feedback_set', 'feedback_get', 'feedback_undo_auto', 'feedback_find', 'retrieval_status',
          'evaluate_personal'].includes(action)) {
          if (!(await ensureReady())) return { ok: false, error: '记忆内核暂未就绪' }
          res = await fetchJsonOnce('/v2/admin', { action, params }, action.startsWith('evaluate_') ? 120_000 : 15_000)
        } else res = await adminDispatch(action, params)
        if (action === 'export_memories') return redactExport(res)
        if (res?.ok && ['feedback_set', 'feedback_undo_auto', 'remember', 'resolve_doubt', 'pin', 'update_event', 'delete_event', 'forget_entity', 'merge_entities', 'persona_save'].includes(action)) invalidatePrompt()
        if (res?.ok && ready && ['remember', 'resolve_doubt', 'update_event'].includes(action)) {
          void fetchJsonOnce('/v2/admin', { action: 'refresh_index' }, 2000).catch(() => {})
        }
        return res
      },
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
        const key = sessionKey(assembleCtx?.agent?.session || assembleCtx?.session || assembleCtx?.agent?.id)
        return lastText.get(key) || ''
      },
    })
  })

  ctx.on('session/event', (session, event) => {
    const type = event?.type
    if (type !== 'user/message' && type !== 'assistant/message') return
    const data = event?.data
    if (closing || stopped || !enabled || !session) return
    const kind = data?.source?.kind ?? data?.message?.source?.kind
    if (type === 'user/message' && typeof kind === 'string' && kind !== 'user') return

    const text = redact(extractText(data))
    if (!text) return
    const key = sessionKey(session)
    const role = type === 'user/message' ? 'user' : 'assistant'

    const delivery = role === 'assistant' ? delivered.get(key) : undefined
    if (role === 'assistant') delivered.delete(key)
    turnQueue.push({ session: key, role, text, at: Date.now(), ...(delivery ? { delivery } : {}) })
    void ensureReady().then(ok => { if (ok) void turnQueue.flush() })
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
      return () => bridge.dispose()
    }, 'hippocampus-deepseek: qq bridge')
  })

  ctx.effect(() => {
    void ensureReady()
    return async () => {
      closing = true
      if (retryTimer) clearTimeout(retryTimer)
      await Promise.allSettled([starting, restarting, ...reporting])
      if (ready && child) await turnQueue.flush()
      await turnQueue.stop()
      pendingStore.close()
      if (ready && child && apiKey) {
        try { await fetchJson('/drain', {}, 32_000) } catch { /* pending turns remain in SQLite */ }
      }
      stopped = true
      await stopKernel()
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
