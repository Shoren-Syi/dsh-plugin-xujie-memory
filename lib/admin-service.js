import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
const HELPER_SCRIPT = join(LIB_DIR, 'admin-helper.py')
const DEFAULT_TIMEOUT_MS = 15_000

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

export function runAdminHelper({ python, dbPath, configPath = '', action, params = {}, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!PYTHON_ADMIN_ACTIONS.has(action)) {
    return Promise.resolve({ ok: false, error: `不支持的操作：${action}` })
  }
  if (!python) {
    return Promise.resolve({ ok: false, error: '未检测到可用 Python 运行时' })
  }
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      HIPPO_LOG: 'off',
    }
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
  dbPath,
  configPath = '',
  getRuntimeInfo = () => ({}),
  restartKernel = async () => false,
  extractNow = async () => ({ ok: false, error: '内核暂不可用' }),
}) {
  return async function dispatch(action, params = {}) {
    if (action === 'runtime_info') {
      return { ok: true, ...getRuntimeInfo() }
    }
    if (action === 'restart_kernel') {
      const restarted = await restartKernel()
      return { ok: restarted, restarted, ...getRuntimeInfo(), ...(restarted ? {} : { error: '内核重启未就绪，请检查日志' }) }
    }
    if (action === 'extract_now') {
      return extractNow(params)
    }
    const result = await runAdminHelper({ python, dbPath, configPath, action, params })
    if (result?.ok && (action === 'config_save' || action === 'config_reset')) {
      const restarted = await restartKernel()
      result.restarted = restarted
      result.runtime = getRuntimeInfo()
    }
    if (result?.ok && (action === 'config_get' || action === 'doctor')) {
      result.runtime = getRuntimeInfo()
    }
    return result
  }
}
